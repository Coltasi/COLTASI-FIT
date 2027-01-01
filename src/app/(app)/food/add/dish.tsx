"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { IconCamera, IconPen, IconSearch, IconX } from "@/components/icons";
import { estimateFood, type Estimate } from "../actions";
import { enqueue, uuid } from "@/lib/offline/outbox";
import type { SavedFood } from "@/lib/offline/food-state";
import { numbersProblem, okAmount } from "@/lib/food-shared";
import { dishLabel, dishTotal, rounded, times, type DishMode, type Ingredient } from "@/lib/dish";
import type { Label, Macros } from "@/lib/portion";
import { Portion, draftAmount, draftLabel, type Draft } from "./portion";
import { shrinkToDataUrl, withTimeout } from "./photo";

type Item = { id: string; name: string; label: Label; savedId: string | null; amount: string };
/** A dish being built. Kept on the phone, because cooking can take longer than the phone keeps the app open. */
export type DishDraft = { name: string; items: Item[]; mode: DishMode; whole: string; ate: string; save: boolean; at: number };
export type DishLog = { name: string; macros: Macros; portion: string | null; label: Label; amount: number; recipe: Ingredient[]; save: boolean };

const KEY = "coltasi-dish-draft";
const KEEP_MS = 24 * 60 * 60_000;
export const emptyDish = (): DishDraft => ({ name: "", items: [], mode: "all", whole: "", ate: "", save: true, at: Date.now() });
/** The unfinished dish on this phone, if it was touched in the last day. */
export function storedDish(): DishDraft | null {
  try {
    const d = JSON.parse(localStorage.getItem(KEY) ?? "null") as DishDraft | null;
    return d && Array.isArray(d.items) && d.items.length && Date.now() - d.at < KEEP_MS ? d : null;
  } catch { return null; }
}
export function storeDish(d: DishDraft | null) {
  try { if (d?.items.length) localStorage.setItem(KEY, JSON.stringify(d)); else localStorage.removeItem(KEY); } catch {}
}
/** A saved dish opened to make again. Each food uses its current saved label, so a corrected label carries through. */
export function dishFrom(s: SavedFood, saved: SavedFood[]): DishDraft {
  return {
    ...emptyDish(), name: s.name, mode: s.label.baseG ? "weigh" : "all",
    items: (s.recipe ?? []).map((i) => {
      const now = saved.find((x) => x.id === i.savedId);
      // Only when it's still measured the same way: 30 means something else per pack than per 100 g.
      const same = now && !!now.label.baseG === !!i.label.baseG && (now.label.unit ?? "g") === (i.label.unit ?? "g");
      return { id: uuid(), name: i.name, label: same ? now.label : i.label, savedId: i.savedId, amount: String(i.amount) };
    }),
  };
}

const num = (v: string) => { const t = v.replace(",", ".").trim(); return t ? okAmount(Number(t)) : null; };
const str = (n: number | null | undefined) => (n == null ? "" : String(n));
const unitOf = (l: Label) => (l.baseG ? (l.unit ?? "g") : "pack");
const MODES: { v: DishMode; l: string }[] = [{ v: "all", l: "All of it" }, { v: "half", l: "Half" }, { v: "weigh", l: "Weigh it" }];
const GRID = { display: "grid", gridTemplateColumns: "minmax(0, 1fr) 114px 56px", gap: 8, alignItems: "center" } as const;
const BLUE = { font: "inherit", minHeight: 52, borderRadius: 14, border: 0, background: "var(--tint-blue)", color: "var(--kingfisher-text)", display: "flex", alignItems: "center", gap: 8, fontSize: 17, fontWeight: 700, cursor: "pointer" } as const;

export function Dish({ start, saved, online, onLog, onClose }: {
  start: DishDraft; saved: SavedFood[]; online: boolean;
  /** Logs it. Returns what went wrong, or null. */
  onLog: (d: DishLog) => Promise<string | null>; onClose: () => void;
}) {
  const [d, setD] = useState(start);
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState<"read" | "log" | null>(null);
  const [err, setErr] = useState<string | null>(null);
  // A food that isn't saved yet: checked in the usual label form before it goes in.
  const [fresh, setFresh] = useState<Draft | null>(null);
  const [saveFresh, setSaveFresh] = useState(true);
  const [focusId, setFocusId] = useState<string | null>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const set = (patch: Partial<DishDraft>) => { setErr(null); setD((x) => ({ ...x, ...patch, at: Date.now() })); };
  useEffect(() => { storeDish(d); }, [d]);

  // The label form takes over the screen; closing it puts you back where you were.
  const returnY = useRef(0);
  const open = !!fresh;
  const wasOpen = useRef(false);
  useLayoutEffect(() => {
    if (open === wasOpen.current) return;
    wasOpen.current = open;
    window.scrollTo(0, open ? 0 : returnY.current);
  }, [open]);
  const openFresh = (x: Draft) => { returnY.current = window.scrollY; setSaveFresh(true); setFresh(x); };

  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const self = d.name.trim().toLowerCase();
  const hits = words.length ? saved.filter((f) => f.name.trim().toLowerCase() !== self && words.every((w) => f.name.toLowerCase().includes(w))).slice(0, 6) : [];

  const addItem = (name: string, label: Label, savedId: string | null, amount: string) => {
    const id = uuid();
    setErr(null); setQ(""); setFocusId(amount ? null : id);
    setD((x) => ({ ...x, at: Date.now(), items: [...x.items, { id, name, label, savedId, amount }] }));
  };
  const blank = (name: string): Draft => ({ name, kcal: "", protein: "", carbs: "", fat: "", fiber: "", per: "100g", packG: "", amount: "", source: "manual" });
  const fromEstimate = (e: Estimate, source: "photo" | "text"): Draft => ({
    ...blank(e.name), kcal: str(e.kcal), protein: str(e.protein_g), carbs: str(e.carbs_g), fat: str(e.fat_g), fiber: str(e.fiber_g), baseG: 100, source, note: e.note, fromLabel: e.fromLabel,
  });

  async function read(photo: File | null) {
    setErr(null);
    const text = q.trim();
    if (navigator.onLine === false) { setErr("No signal, so it can't read that. Use Type it in."); return; }
    setBusy("read");
    try {
      const url = photo ? await shrinkToDataUrl(photo) : null;
      const r = await withTimeout(estimateFood({ photo: url, text }));
      if ("error" in r) { setErr(r.error); openFresh(blank(text)); } else openFresh(fromEstimate(r, photo ? "photo" : "text"));
    } catch { setErr("Couldn't read that. Try again, or use Type it in."); }
    setBusy(null);
  }

  async function addFresh() {
    if (!fresh) return;
    const label = draftLabel(fresh), amount = draftAmount(fresh), name = fresh.name.trim().slice(0, 80);
    if (!name) { setErr("Give it a name."); return; }
    if (!label) { setErr("Enter the calories."); return; }
    if (!amount) { setErr("Enter how much went in."); return; }
    const bad = numbersProblem(label, "The label");
    if (bad) { setErr(bad); return; }
    let savedId: string | null = null;
    if (saveFresh) {
      // Same name already saved: it gets this label, as when logging.
      savedId = saved.find((s) => s.name.trim().toLowerCase() === name.toLowerCase())?.id ?? uuid();
      try { await enqueue({ a: "savedPut", id: savedId, name, label, amount, at: new Date().toISOString() }); }
      catch { setErr("Couldn't save on this phone. Free up some space and try again."); return; }
    }
    addItem(name, label, savedId, String(amount));
    setFresh(null);
  }

  const counted = d.items.flatMap((i) => { const amount = num(i.amount); return amount ? [{ ...i, amount }] : []; });
  const total = dishTotal(counted);
  const weigh = d.mode === "weigh";
  const whole = weigh ? num(d.whole) : null, ate = weigh ? num(d.ate) : null;
  const share = d.mode === "all" ? 1 : d.mode === "half" ? 0.5 : whole && ate ? ate / whole : null;
  const had = share == null ? null : rounded(times(total, share));
  const per = whole ? times(total, 100 / whole) : null;

  async function log() {
    const name = d.name.trim().slice(0, 80);
    if (!d.items.length) { setErr("Add at least one food."); return; }
    const missing = d.items.find((i) => !num(i.amount));
    if (missing) { setErr(`Enter how much ${missing.name} went in.`); return; }
    if (!name) { setErr("Give the dish a name."); return; }
    if (weigh && !whole) { setErr("Weigh the whole dish once it's cooked."); return; }
    if (weigh && !ate) { setErr("Enter the weight of your plate."); return; }
    if (weigh && ate! > whole!) { setErr("Your plate can't weigh more than the whole dish."); return; }
    if (!had) return;
    const label = dishLabel(total, whole);
    const bad = numbersProblem(had) ?? (d.save ? numbersProblem(label, "The whole dish") : null);
    if (bad) { setErr(bad); return; }
    setBusy("log"); setErr(null);
    const problem = await onLog({
      name, macros: had, portion: weigh ? `${Math.round(ate!)} g` : d.mode === "half" ? "Half" : null, label, amount: weigh ? ate! : share!, save: d.save,
      recipe: counted.map(({ name: n, label: l, amount, savedId }) => ({ name: n, label: l, amount, savedId })),
    });
    setBusy(null);
    if (problem) setErr(problem); else storeDish(null);
  }

  if (fresh) {
    return (
      <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 16 }}>
        <h2 className="sec">New food for this dish</h2>
        <Portion draft={fresh} onChange={setFresh} saveIt={saveFresh} onSaveIt={setSaveFresh} busy={false} onSubmit={addFresh} forDish />
        {err ? <p className="err" role="alert">{err}</p> : null}
        <button type="button" className="btn2" style={{ height: 50, width: "100%" }} onClick={() => { setFresh(null); setErr(null); }}>Cancel</button>
      </div>
    );
  }

  const cell = (m: Macros | null, k: keyof Macros) => (m == null || m[k] == null ? "–" : k === "kcal" ? Math.round(m.kcal).toLocaleString("en-US") : `${Math.round(m[k]!)} g`);
  const rows: [string, keyof Macros][] = [["Calories", "kcal"], ["Fat", "fat_g"], ["Carbs", "carbs_g"], ["Fiber", "fiber_g"], ["Protein", "protein_g"]];
  const th = { textAlign: "right", padding: "0 0 8px", fontSize: 15, fontWeight: 600, color: "var(--on-navy-muted)" } as const;
  const td = { textAlign: "right", padding: "11px 0", borderTop: "1px solid #3b5788" } as const;

  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 24 }}>
      <label style={{ display: "block" }}>
        <span className="flab" style={{ fontSize: 17, fontWeight: 700 }}>Dish name</span>
        <input className="fld" value={d.name} maxLength={80} onChange={(e) => set({ name: e.target.value })} placeholder="Peanut butter pancakes" />
      </label>

      <section aria-label="What's in it">
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", minHeight: 48 }}>
          <h2 className="sec">What&apos;s in it</h2>
          {d.items.length ? <button type="button" className="pill" onClick={() => setEditing((v) => !v)}>{editing ? "Done" : "Edit"}</button> : null}
        </div>
        {d.items.length ? (
          <div style={{ ...GRID, padding: "8px 0", fontSize: 15, fontWeight: 600, color: "var(--muted)", borderBottom: "1px solid var(--line-strong)" }}>
            <span>Food</span><span>Amount</span><span style={{ textAlign: "right" }}>{editing ? "" : "kcal"}</span>
          </div>
        ) : null}
        {d.items.map((i) => {
          const a = num(i.amount), u = unitOf(i.label);
          return (
            <div key={i.id} style={{ ...GRID, minHeight: 64, padding: "8px 0", borderBottom: "1px solid var(--line-strong)", fontSize: 16 }}>
              <span style={{ fontWeight: 600, lineHeight: 1.3, overflowWrap: "anywhere" }}>{i.name}</span>
              <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <input className="fld" inputMode="decimal" autoFocus={i.id === focusId} aria-label={`${i.name}, amount in ${u === "pack" ? "packs or servings" : u}`} value={i.amount}
                  onChange={(e) => set({ items: d.items.map((x) => (x.id === i.id ? { ...x, amount: e.target.value } : x)) })}
                  style={{ width: 70, height: 48, padding: "0 4px", textAlign: "center", fontSize: 17, fontWeight: 700 }} />
                <span style={{ color: "var(--muted)" }}>{u}</span>
              </span>
              {editing ? (
                <button type="button" aria-label={`Remove ${i.name}`} onClick={() => set({ items: d.items.filter((x) => x.id !== i.id) })}
                  style={{ justifySelf: "end", width: 48, height: 48, border: 0, borderRadius: 12, background: "var(--tint-crimson)", color: "var(--bad-text)", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}><IconX size={20} /></button>
              ) : <span className="num" style={{ textAlign: "right", fontWeight: 700 }}>{a ? Math.round(dishTotal([{ label: i.label, amount: a }]).kcal).toLocaleString("en-US") : "–"}</span>}
            </div>
          );
        })}

        <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) 52px", gap: 10, paddingTop: 14 }}>
          <input className="fld" type="search" value={q} onChange={(e) => { setQ(e.target.value); setErr(null); }} placeholder="Add a food" aria-label="Add a food" style={{ height: 52, border: "2px solid var(--rust)" }} />
          <button type="button" aria-label="New food: photograph its label" disabled={!!busy} onClick={() => cameraRef.current?.click()} style={{ ...BLUE, justifyContent: "center" }}><IconCamera size={24} /></button>
        </div>
        <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void read(f); }} />
        {busy === "read" ? <p role="status" style={{ fontSize: 17, fontWeight: 600, paddingTop: 12 }}>Reading…</p> : null}
        {q.trim() ? (
          <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 8, paddingTop: 10 }}>
            {hits.map((f) => (
              <button key={f.id} type="button" onClick={() => addItem(f.name, f.label, f.id, f.label.baseG ? "" : "1")} style={{ ...BLUE, justifyContent: "space-between", padding: "6px 16px", textAlign: "left", lineHeight: 1.3 }}>
                <span style={{ minWidth: 0, overflowWrap: "anywhere" }}>{f.name}</span><span aria-hidden="true" style={{ fontSize: 24 }}>+</span>
              </button>
            ))}
            {online ? (
              <button type="button" className="btn2" disabled={!!busy} onClick={() => read(null)} style={{ height: 52, justifyContent: "flex-start", fontSize: 16, minWidth: 0 }}>
                <IconSearch size={20} /><span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>Estimate &ldquo;{q.trim()}&rdquo;</span>
              </button>
            ) : null}
            <button type="button" className="btn2" disabled={!!busy} onClick={() => { setErr(null); openFresh(blank(q.trim().slice(0, 80))); }} style={{ height: 52, justifyContent: "flex-start", fontSize: 16 }}><IconPen size={18} />Type it in</button>
          </div>
        ) : null}
      </section>

      {d.items.length ? (
        <>
          <section style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 10 }}>
            <h2 className="sec">How much did you have?</h2>
            <div role="group" aria-label="How much did you have?" style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 8 }}>
              {MODES.map((m) => {
                const on = m.v === d.mode;
                return <button key={m.v} type="button" aria-pressed={on} onClick={() => set({ mode: m.v })}
                  style={{ font: "inherit", height: 54, borderRadius: 14, border: "1.5px solid #1b6f89", background: on ? "#1b6f89" : "var(--surface)", color: on ? "#fff" : "var(--navy)", fontSize: 17, fontWeight: 700, cursor: "pointer" }}>{m.l}</button>;
              })}
            </div>
            {weigh ? (
              <>
                <Weight label="Whole dish, cooked" value={d.whole} onChange={(v) => set({ whole: v })} />
                <Weight label="Your plate" value={d.ate} onChange={(v) => set({ ate: v })} />
              </>
            ) : null}
          </section>

          <section aria-label="Totals" style={{ background: "var(--navy-fill)", color: "var(--on-navy)", borderRadius: 20, padding: "18px 14px 10px" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", tableLayout: "fixed", fontSize: 17 }}>
              <thead><tr>
                <th scope="col" style={{ ...th, width: weigh ? "27%" : "36%", textAlign: "left" }}><span className="sr-only">Nutrition</span></th>
                <th scope="col" style={weigh ? { ...th, width: "20%" } : th}>Whole</th>
                {weigh ? <th scope="col" style={{ ...th, width: "28%" }}>Per 100 g</th> : null}
                <th scope="col" style={{ ...th, fontWeight: 700, color: "var(--accent-on-navy)" }}>You had</th>
              </tr></thead>
              <tbody>
                {rows.map(([l, k]) => (
                  <tr key={k}>
                    <th scope="row" style={{ ...td, textAlign: "left", fontWeight: 700 }}>{l}</th>
                    <td style={td}>{cell(total, k)}</td>
                    {weigh ? <td style={td}>{cell(per, k)}</td> : null}
                    <td style={{ ...td, fontWeight: 800 }}>{cell(had, k)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 10 }}>
            <label style={{ display: "flex", alignItems: "center", gap: 12, minHeight: 48, fontSize: 17, fontWeight: 600 }}>
              <input type="checkbox" checked={d.save} onChange={(e) => set({ save: e.target.checked })} style={{ width: 26, height: 26, accentColor: "#1b6f89" }} />
              Save this dish for next time
            </label>
            {err ? <p className="err" role="alert" style={{ fontSize: 16 }}>{err}</p> : null}
            <button type="button" className="btn" disabled={!!busy} onClick={log} style={{ height: 60, borderRadius: 16, fontSize: 18 }}>
              {busy === "log" ? "Logging…" : had && had.kcal ? `Log ${had.kcal.toLocaleString("en-US")} kcal` : "Log it"}
            </button>
          </div>
        </>
      ) : err ? <p className="err" role="alert" style={{ fontSize: 16 }}>{err}</p> : null}

      <div style={{ display: "grid", gridTemplateColumns: d.items.length ? "repeat(2, minmax(0, 1fr))" : "minmax(0, 1fr)", gap: 10 }}>
        <button type="button" className="btn2" disabled={busy === "log"} onClick={onClose} style={{ height: 52, fontSize: 16 }}>{d.items.length ? "Finish later" : "Cancel"}</button>
        {d.items.length ? <button type="button" className="btn2" disabled={busy === "log"} onClick={() => { if (confirm("Clear this dish and start over?")) { setD(emptyDish()); setEditing(false); setErr(null); } }} style={{ height: 52, fontSize: 16 }}>Start over</button> : null}
      </div>
    </div>
  );
}

function Weight({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 17, fontWeight: 600 }}>
      <span style={{ flex: 1 }}>{label}</span>
      <input className="fld" inputMode="decimal" value={value} onChange={(e) => onChange(e.target.value)} style={{ width: 88, padding: "0 4px", textAlign: "center", fontSize: 18, fontWeight: 700 }} />
      <span style={{ width: 14, color: "var(--muted)" }}>g</span>
    </label>
  );
}
