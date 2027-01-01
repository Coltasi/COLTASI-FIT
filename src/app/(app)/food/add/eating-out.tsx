"use client";

import { useState } from "react";
import { estimateMeal } from "../actions";
import { itemBad, itemKcal, mealName, mealsAt, outTotals, resize, SIZES, toItem, type OutItem, type OutSize, type OutTotals, type PastMeal } from "@/lib/eating-out";
import { fiberTarget } from "@/lib/food-shared";
import { holdMeal } from "@/lib/offline/food-meals";
import { uuid } from "@/lib/offline/outbox";
import type { FoodKit } from "@/lib/offline/food-state";

export type OutEntry = OutTotals & { name: string; place: string | null; portion: string | null };

const ESTIMATE_TIMEOUT_MS = 30_000;
const num = (n: number) => Math.round(n).toLocaleString("en-US");

/** A meal you couldn't weigh: describe it, pick a size, fix anything that looks off, log it as an estimate. */
export function EatingOut({ day, kit, online, onLog, onHeld }: {
  day: string; kit: FoodKit | null | undefined; online: boolean; onLog: (e: OutEntry) => Promise<string | null>; onHeld: () => void;
}) {
  const [where, setWhere] = useState("");
  const [text, setText] = useState("");
  const [size, setSize] = useState<OutSize>("Normal");
  const [items, setItems] = useState<OutItem[] | null>(null);
  /** The words the estimate on screen is for. */
  const [doneFor, setDoneFor] = useState("");
  /** Set when these are a past meal's numbers: no size to pick, they're already what you had. */
  const [reused, setReused] = useState(false);
  const [busy, setBusy] = useState<"estimate" | "log" | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const place = where.trim().slice(0, 60) || null;
  const past: PastMeal[] = items ? [] : mealsAt(kit?.outs ?? [], where);
  const totals = items ? outTotals(items, size) : null;
  const stale = !!items && text.trim() !== doneFor;

  async function estimate() {
    const t = text.trim();
    if (!t) { setErr("Type what you ate first."); return; }
    setErr(null);
    const hold = async () => {
      try { await holdMeal({ id: uuid(), day, text: t, place, size, at: new Date().toISOString() }); onHeld(); }
      catch { setErr("Couldn't keep this on your phone. Free up some space and try again."); }
    };
    if (!online || navigator.onLine === false) { await hold(); return; }
    setBusy("estimate");
    try {
      const r = await Promise.race([estimateMeal(t), new Promise<never>((_, no) => setTimeout(() => no(new Error("timeout")), ESTIMATE_TIMEOUT_MS))]);
      if ("error" in r) setErr(r.error);
      else { setItems(r.foods.map(toItem)); setDoneFor(t); setReused(false); }
    } catch { await hold(); }
    setBusy(null);
  }

  function reuse(m: PastMeal) {
    setErr(null); setWhere(m.place); setText(m.name); setDoneFor(m.name.trim()); setSize("Normal"); setReused(true);
    setItems([{ name: m.name, kcal: m.kcal, fat_g: m.fat_g, carbs_g: m.carbs_g, fiber_g: m.fiber_g, protein_g: m.protein_g, adjust: 1, typed: String(m.kcal) }]);
  }

  async function log() {
    if (!items || !totals) return;
    const bad = items.find(itemBad);
    if (bad) { setErr(`Enter the calories for ${bad.name}.`); return; }
    setBusy("log"); setErr(null);
    const problem = await onLog({ ...totals, name: mealName(text || doneFor), place, portion: reused || size === "Normal" ? null : `${size} meal` });
    if (problem) { setErr(problem); setBusy(null); }
  }

  // The day's totals are only shown when the phone has that day's entries.
  const t = kit?.targets;
  const had = kit && day >= kit.from ? kit.entries.filter((e) => e.day === day) : null;
  const sum = (k: "kcal" | "fat_g" | "carbs_g" | "fiber_g" | "protein_g") => (had ?? []).reduce((s, e) => s + Number(e[k] ?? 0), 0);
  const rows = totals ? [
    { name: "Calories", key: "kcal" as const, target: t?.kcal, unit: "" },
    { name: "Fat", key: "fat_g" as const, target: t?.fat, unit: " g" },
    { name: "Carbs", key: "carbs_g" as const, target: t?.carbs, unit: " g" },
    { name: "Fiber", key: "fiber_g" as const, target: fiberTarget(t?.kcal), unit: " g" },
    { name: "Protein", key: "protein_g" as const, target: t?.protein, unit: " g" },
  ] : [];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <h2 className="sec" style={{ fontSize: 24 }}>Eating out</h2>

      <label style={{ display: "block" }}>
        <span className="flab" style={{ fontSize: 17 }}>Where? (optional)</span>
        <input className="fld" value={where} maxLength={60} autoComplete="off" onChange={(e) => setWhere(e.target.value)} placeholder="Restaurant or friend" style={{ fontSize: 17 }} />
      </label>

      {past.length ? (
        <section aria-label="What you had there before">
          <h3 style={{ fontSize: 17, fontWeight: 700 }}>What you had there</h3>
          <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 8, marginTop: 8 }}>
            {past.map((m) => (
              <button key={m.id} type="button" disabled={!!busy} onClick={() => reuse(m)}
                style={{ font: "inherit", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, minHeight: 56, padding: "10px 14px", borderRadius: 14, border: "1.5px solid var(--kingfisher)", background: "var(--surface)", color: "var(--navy)", textAlign: "left", cursor: "pointer" }}>
                <span style={{ minWidth: 0 }}>
                  <span style={{ display: "block", fontSize: 17, fontWeight: 600, lineHeight: 1.3 }}>{m.name}</span>
                  <span style={{ display: "block", fontSize: 15, color: "var(--muted)" }}>{m.place}</span>
                </span>
                <span className="num" style={{ fontSize: 17, whiteSpace: "nowrap" }}>{num(m.kcal)} kcal</span>
              </button>
            ))}
          </div>
        </section>
      ) : null}

      <label style={{ display: "block" }}>
        <span className="flab" style={{ fontSize: 17 }}>What did you eat?</span>
        <textarea className="fld" value={text} maxLength={300} onChange={(e) => setText(e.target.value)} placeholder="Roast chicken, potatoes, side salad" style={{ fontSize: 17 }} />
        <span style={{ display: "block", fontSize: 16, color: "var(--muted)", lineHeight: 1.4, marginTop: 6 }}>Say if it was grilled, fried or creamy.</span>
      </label>

      {reused ? null : (
        <div>
          <span className="flab" style={{ fontSize: 17 }}>How big was it?</span>
          <div role="group" aria-label="Meal size" style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 8 }}>
            {SIZES.map((s) => (
              <button key={s} type="button" aria-pressed={s === size} onClick={() => { if (s === size) return; setItems((x) => x && resize(x, size)); setSize(s); }}
                style={{ font: "inherit", height: 52, borderRadius: 14, border: "1.5px solid var(--kingfisher)", fontSize: 17, fontWeight: 700, cursor: "pointer",
                  background: s === size ? "#1b6f89" : "var(--surface)", color: s === size ? "#fff" : "var(--navy)" }}>{s}</button>
            ))}
          </div>
        </div>
      )}

      {!items || stale ? (
        <button type="button" className={items ? "btn2" : "btn"} style={{ height: 56, width: "100%", fontSize: 17 }} disabled={!!busy} onClick={estimate}>
          {busy === "estimate" ? "Estimating…" : !online ? "Save and estimate later" : items ? "Estimate again" : "Estimate"}
        </button>
      ) : null}
      {err ? <p className="err" role="alert">{err}</p> : null}

      {items && totals ? (
        <>
          <section aria-label="Best guess">
            <h3 className="sec">{reused ? "Same as last time" : "Best guess"}</h3>
            <p style={{ fontSize: 16, color: "var(--muted)", lineHeight: 1.4, marginTop: 4 }}>Change any calories that look wrong.</p>
            <div style={{ marginTop: 6 }}>
              {items.map((i, n) => (
                <label key={n} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, minHeight: 64, borderBottom: "1px solid var(--line)", fontSize: 17 }}>
                  <span style={{ minWidth: 0, fontWeight: 600, lineHeight: 1.3, overflowWrap: "anywhere" }}>{i.name}</span>
                  <span style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
                    <input className="fld" inputMode="numeric" aria-label={`Calories for ${i.name}`} value={i.typed ?? String(itemKcal(i, size))}
                      onChange={(e) => { const v = e.target.value; setItems((x) => x && x.map((y, k) => (k === n ? { ...y, typed: v } : y))); }}
                      style={{ width: 84, textAlign: "right", fontSize: 17, ...(itemBad(i) ? { borderColor: "var(--rust)" } : {}) }} />
                    <span style={{ fontSize: 16, color: "var(--muted)" }}>kcal</span>
                  </span>
                </label>
              ))}
            </div>
          </section>

          <section className="feature" aria-label="Totals" style={{ padding: 18, borderRadius: 20 }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 17 }}>
              <thead>
                <tr style={{ color: "var(--on-navy-muted)", fontSize: 15 }}>
                  <th scope="col" style={{ textAlign: "left", fontWeight: 600, paddingBottom: 8 }}>Total</th>
                  <th scope="col" style={{ textAlign: "right", fontWeight: 600, paddingBottom: 8 }}>This meal</th>
                  {had ? <th scope="col" style={{ textAlign: "right", fontWeight: 600, paddingBottom: 8 }}>Your day</th> : null}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.name} style={{ borderTop: "1px solid var(--navy-2)" }}>
                    <th scope="row" style={{ textAlign: "left", fontWeight: 700, padding: "11px 0" }}>{r.name}</th>
                    <td className="num" style={{ textAlign: "right" }}>{totals[r.key] == null ? "–" : `${num(totals[r.key]!)}${r.unit}`}</td>
                    {had ? <td className="num" style={{ textAlign: "right", fontWeight: 500, whiteSpace: "nowrap" }}>{num(sum(r.key) + Number(totals[r.key] ?? 0))}{r.target ? ` / ${num(r.target)}` : ""}{r.unit}</td> : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <button type="button" className="btn" style={{ height: 56, width: "100%", fontSize: 18 }} disabled={!!busy || stale} onClick={log}>{busy === "log" ? "Logging…" : "Log as estimate"}</button>
        </>
      ) : null}
    </div>
  );
}
