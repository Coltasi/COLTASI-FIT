"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { IconGlass, IconCamera, IconFood, IconImage, IconPen, IconScale, IconSearch, IconX } from "@/components/icons";
import { estimateFood } from "../actions";
import { enqueue, flushFood, uuid } from "@/lib/offline/outbox";
import { refreshFood, useFoodKit } from "@/lib/offline/food";
import { holdPhoto } from "@/lib/offline/food-photos";
import { useSync } from "@/lib/offline/use-sync";
import type { SavedFood } from "@/lib/offline/food-state";
import type { FoodEntry } from "@/lib/offline/types";
import { numbersProblem } from "@/lib/food-shared";
import { HeldPhotos } from "../held-photos";
import { HeldMeals } from "../held-meals";
import { EatingOut, type OutEntry } from "./eating-out";
import { Portion, type Draft, draftLabel, draftAmount, labelKey } from "./portion";
import { Dish, dishFrom, emptyDish, storedDish, type DishDraft, type DishLog } from "./dish";
import { shrinkToDataUrl, withTimeout } from "./photo";
import type { Ingredient } from "@/lib/dish";
import { portionText, scale, type Label } from "@/lib/portion";

export type Saved = SavedFood;

const str = (n: number | null | undefined) => (n == null ? "" : String(n));
const blank: Draft = { name: "", kcal: "", protein: "", carbs: "", fat: "", fiber: "", per: "100g", packG: "", amount: "", source: "manual" };

/** `onDone`: set by the on-phone screen, which closes this itself instead of going to another page. */
export function AddFood({ day, back, saved: fromServer, onDone }: { day: string; back: string; saved: Saved[]; onDone?: () => void }) {
  const router = useRouter();
  // The phone's list includes anything saved or removed with no signal.
  const kit = useFoodKit();
  const saved = kit?.saved ?? fromServer;
  const { online } = useSync();
  useEffect(() => { void refreshFood(); }, []);
  // A photo taken with no signal, waiting for its grams.
  const [held, setHeld] = useState<{ photo: string; grams: string; name: string } | null>(null);
  // The Eating out form takes over the screen, like the entry panel.
  const [out, setOut] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [photo, setPhoto] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  // Building a dish from several foods takes over the screen, like the entry panel does.
  const [dish, setDish] = useState<DishDraft | null>(null);
  const [unfinished, setUnfinished] = useState<DishDraft | null>(null);
  useEffect(() => { const t = setTimeout(() => setUnfinished(storedDish()), 0); return () => clearTimeout(t); }, []);
  const [saveIt, setSaveIt] = useState(true);
  const [manage, setManage] = useState(false);
  // One box for everything: typing filters saved foods, and the same words feed Estimate when nothing matches.
  // With no search, the 8 most recently used saved foods show and the rest are one tap away.
  const [q, setQ] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const desc = q;
  const [showAll, setShowAll] = useState(false);
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  // Keep saved foods in the order they had when you opened this screen, so logging one doesn't
  // reshuffle the list under your thumb (new saved foods go first).
  const [firstOrder] = useState(() => new Map(saved.map((f, i) => [f.id, i])));
  const ordered = [...saved].sort((a, b) => (firstOrder.get(a.id) ?? -1) - (firstOrder.get(b.id) ?? -1));
  const shown = words.length ? ordered.filter((f) => words.every((w) => f.name.toLowerCase().includes(w))) : showAll ? ordered : ordered.slice(0, 8);
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  // Everything logged while on this screen. You stay here to add more; Done goes back to Food.
  const [added, setAdded] = useState<{ name: string; kcal: number; protein: number }[]>([]);
  // The entry panel takes over the screen, so it opens at the top without scrolling to find it.
  // Closing it puts you back where you were. Nothing else here moves the page.
  const returnY = useRef(0);
  const open = !!draft || out || !!dish;
  const wasOpen = useRef(false);
  useLayoutEffect(() => {
    if (open === wasOpen.current) return;
    wasOpen.current = open;
    window.scrollTo(0, open ? 0 : returnY.current);
  }, [open]);
  const openDish = (d: DishDraft) => { if (!open) returnY.current = window.scrollY; setErr(null); setDraft(null); setDish(d); };
  const openDraft = (d: Draft) => { returnY.current = window.scrollY; setDraft(d); };

  const openOut = () => { returnY.current = window.scrollY; setErr(null); setHeld(null); setOut(true); };

  // Keep an unfinished entry if you leave the screen (or the phone reloads it) before tapping Log it.
  const draftKey = `coltasi-food-draft-${day}`;
  const restored = useRef(false);
  useEffect(() => {
    let v: { draft?: Draft; saveIt?: boolean; desc?: string } | null = null;
    try { v = JSON.parse(sessionStorage.getItem(draftKey) ?? "null"); } catch {}
    const t = setTimeout(() => {
      if (v?.draft) { setDraft(v.draft); setSaveIt(v.saveIt ?? true); setQ(v.desc ?? ""); }
      restored.current = true;
    }, 0);
    return () => clearTimeout(t);
  }, [draftKey]);
  useEffect(() => {
    if (!restored.current) return;
    try {
      if (draft) sessionStorage.setItem(draftKey, JSON.stringify({ draft, saveIt, desc }));
      else sessionStorage.removeItem(draftKey);
    } catch {}
  }, [draftKey, draft, saveIt, desc]);

  const logged = (name: string, kcal: number, protein: number) => {
    setAdded((a) => [...a, { name, kcal, protein }]);
    setDraft(null); setOut(false); setQ(""); setPhoto(null); setSaveIt(true); setErr(null);
  };
  const finish = async () => {
    if (onDone) { onDone(); return; }
    // Still on the phone only: the server's Food screen wouldn't show it yet.
    if (!(await flushFood())) { window.location.assign(back.replace("/food", "/food/live")); return; }
    router.push(back); router.refresh();
  };

  /** Saves on the phone first; the outbox sends it. */
  async function put(entry: Omit<FoodEntry, "id" | "day" | "at">, rest: { savedId: string | null; amount: number | null; save: { label: Label; amount: number; recipe?: Ingredient[] } | null }) {
    const bad = numbersProblem(entry) ?? (rest.save ? numbersProblem(rest.save.label, "The label") : null);
    if (bad) return bad;
    try {
      await enqueue({
        a: "food", entry: { ...entry, name: entry.name.trim().slice(0, 80), id: uuid(), day, at: new Date().toISOString() },
        savedId: rest.savedId, amount: rest.amount, save: rest.save ? { ...rest.save, id: rest.savedId ?? uuid() } : null,
      });
      return null;
    } catch {
      return "Couldn't save on this phone. Free up some space and try again.";
    }
  }

  async function logOut(e: OutEntry) {
    const problem = await put({ ...e, source: "out" }, { savedId: null, amount: null, save: null });
    if (!problem) logged(e.name, e.kcal, e.protein_g);
    return problem;
  }

  async function logDish(d: DishLog) {
    const problem = await put({ name: d.name, ...d.macros, portion: d.portion, source: "manual" },
      { savedId: null, amount: null, save: d.save ? { label: d.label, amount: d.amount, recipe: d.recipe } : null });
    if (problem) return problem;
    setDish(null); setUnfinished(null);
    logged(d.name, d.macros.kcal, d.macros.protein_g);
    return null;
  }

  /** Opens a saved dish to make it again. An unfinished one is only replaced if you say so. */
  function remake(s: Saved) {
    const left = storedDish();
    if (left && !confirm(`Replace your unfinished ${left.name.trim() || "dish"}?`)) return;
    openDish(dishFrom(s, saved));
  }
  const recipeOf = draft?.savedId ? saved.find((s) => s.id === draft.savedId && s.recipe?.length) : undefined;

  async function tapSaved(s: Saved) {
    if (manage) {
      if (!confirm(`Remove ${s.name} from saved foods?`)) return;
      await enqueue({ a: "savedDelete", savedId: s.id });
      return;
    }
    const l = s.label;
    setErr(null);
    const d: Draft = { name: s.name, kcal: str(l.kcal), protein: str(l.protein_g), carbs: str(l.carbs_g), fat: str(l.fat_g), ...(l.fiber_g === undefined ? {} : { fiber: str(l.fiber_g) }), per: l.baseG ? "100g" : "pack",
      baseG: l.baseG, unit: l.unit ?? "g", packG: str(l.packG), amount: str(s.lastAmount ?? (l.baseG ?? 1)), source: "saved", savedId: s.id };
    openDraft({ ...d, orig: labelKey(d) });
  }

  /** The + on a saved food: log the same amount as last time, in one tap. */
  async function quickSaved(s: Saved) {
    setBusy(`saved-${s.id}`); setErr(null);
    const amount = s.lastAmount ?? (s.label.baseG ?? 1);
    const m = scale(s.label, amount);
    const problem = await put({ name: s.name, ...m, portion: portionText(s.label, amount), source: "saved" }, { savedId: s.id, amount, save: null });
    setBusy(null);
    if (problem) { setErr(problem); return; }
    logged(s.name, m.kcal, m.protein_g);
  }

  async function onPhoto(f: File | undefined) {
    if (!f) return;
    setErr(null); setHeld(null);
    let url: string;
    try { url = await shrinkToDataUrl(f); } catch { setErr("Couldn't open that photo."); return; }
    const keep = () => { setDraft(null); setPhoto(null); setHeld({ photo: url, grams: "", name: q.trim().slice(0, 60) }); };
    if (navigator.onLine === false) { keep(); return; }
    setBusy("estimate"); setPhoto(url);
    try {
      const r = await withTimeout(estimateFood({ photo: url, text: desc }));
      if ("error" in r) { setErr(r.error); openDraft({ ...blank, name: desc || "Meal" }); }
      else openDraft(fromEstimate(r, "photo"));
    } catch { keep(); }
    setBusy(null);
  }

  async function savePhoto() {
    if (!held) return;
    const grams = Number(held.grams.replace(",", ".").trim());
    if (!(grams > 0 && grams <= 5000)) { setErr("Enter how many grams you had."); return; }
    try {
      await holdPhoto({ id: uuid(), day, grams, name: held.name.trim(), photo: held.photo, at: new Date().toISOString() });
    } catch { setErr("Couldn't keep that photo on this phone. Free up some space and try again."); return; }
    setHeld(null); setQ(""); setErr(null);
  }

  async function onDescribe() {
    if (!desc.trim()) { setErr("Type what you ate in the search box first."); return; }
    setErr(null); setBusy("estimate");
    try {
      const r = await withTimeout(estimateFood({ photo, text: desc }));
      if ("error" in r) { setErr(r.error); openDraft({ ...blank, name: desc.slice(0, 60) }); }
      else openDraft(fromEstimate(r, photo ? "photo" : "text"));
    } catch { setErr("No signal, so it can't estimate. Enter the numbers yourself."); openDraft({ ...blank, name: desc.slice(0, 60) }); }
    setBusy(null);
  }

  /** Estimates come back per 100 g. From a photo you weigh it, so grams start empty; from a description we use the guess. */
  function fromEstimate(e: { name: string; kcal: number; protein_g: number; carbs_g: number | null; fat_g: number | null; fiber_g: number | null; grams: number | null; note?: string | null; fromLabel?: boolean }, source: "photo" | "text"): Draft {
    setSaveIt(true);
    return { name: e.name, kcal: str(e.kcal), protein: str(e.protein_g), carbs: str(e.carbs_g), fat: str(e.fat_g), fiber: str(e.fiber_g), per: "100g", baseG: 100, packG: "",
      amount: source === "text" ? str(e.grams) : "", source, note: e.note, fromLabel: e.fromLabel, guessG: e.grams };
  }

  async function submit() {
    if (!draft) return;
    const label = draftLabel(draft), amount = draftAmount(draft);
    if (!draft.name.trim()) { setErr("Give it a name."); return; }
    if (!label) { setErr("Enter the calories."); return; }
    if (!amount) { setErr(draft.per === "100g" ? `Enter how many ${draft.unit === "ml" ? "millilitres" : "grams"} you had.` : "Pick how much you had."); return; }
    setBusy("log"); setErr(null);
    const m = scale(label, amount);
    // A saved food logged as it was keeps its label. Changed before logging: update the saved food too.
    const asSaved = !!draft.savedId && draft.orig === labelKey(draft);
    const problem = await put(
      { name: draft.name, ...m, portion: portionText(label, amount), source: draft.source },
      { savedId: draft.savedId ?? null, amount, save: !asSaved && (saveIt || draft.savedId) ? { label, amount } : null },
    );
    setBusy(null);
    if (problem) { setErr(problem); return; }
    if (q.trim()) returnY.current = 0; // the search clears, so the old spot no longer means anything
    logged(draft.name.trim(), m.kcal, m.protein_g);
  }

  if (dish) {
    return <Dish start={dish} saved={saved} online={online} onLog={logDish}
      onClose={() => { setUnfinished(storedDish()); setDish(null); }} />;
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {open ? null : <div style={{ position: "relative" }}>
        <span aria-hidden="true" style={{ position: "absolute", left: 14, top: "50%", transform: "translateY(-50%)", color: "var(--ember-text)", display: "flex" }}><IconSearch size={20} /></span>
        <input className="fld" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search or describe a meal" aria-label="Search saved foods or describe a meal"
          onKeyDown={(e) => { if (e.key === "Enter" && q.trim() && !shown.length) { e.preventDefault(); onDescribe(); } }}
          style={{ paddingLeft: 44, paddingRight: q ? 52 : undefined, border: "2px solid var(--rust)", width: "100%" }} ref={searchRef} />
        {q ? (
          <button type="button" aria-label="Clear search" onClick={() => { setQ(""); setErr(null); searchRef.current?.focus(); }}
            style={{ position: "absolute", right: 4, top: "50%", transform: "translateY(-50%)", width: 48, height: 48, border: 0, borderRadius: 10, background: "transparent", color: "var(--muted)", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}>
            <IconX size={22} />
          </button>
        ) : null}
      </div>}

      {!open && !q.trim() ? (
        <div style={{ display: "grid", gap: 10 }}>
          <button type="button" className="btn" disabled={!!busy} onClick={() => cameraRef.current?.click()} style={{ height: 56, width: "100%", gap: 10 }}>
            <IconCamera size={22} />Take a photo
          </button>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0,1fr))", gap: 10 }}>
            <button type="button" disabled={!!busy} onClick={() => galleryRef.current?.click()} style={blueBtn}>
              <IconImage size={20} />Gallery
            </button>
            <button type="button" disabled={!!busy} onClick={() => { setErr(null); setSaveIt(true); openDraft(blank); }} style={blueBtn}>
              <IconPen size={18} />Type it in
            </button>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0,1fr))", gap: 10 }}>
            <button type="button" disabled={!!busy} onClick={openOut} style={blueBtn}>
              <IconFood size={20} />Eating out
            </button>
            <button type="button" disabled={!!busy} onClick={() => openDish(unfinished ?? emptyDish())} style={blueBtn}>
              <IconScale size={20} />{unfinished ? "Finish dish" : "Build a dish"}
            </button>
          </div>
        </div>
      ) : null}
      <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { onPhoto(e.target.files?.[0]); e.target.value = ""; }} />
      <input ref={galleryRef} type="file" accept="image/*" hidden onChange={(e) => { onPhoto(e.target.files?.[0]); e.target.value = ""; }} />

      {busy === "estimate" ? (
        <div className="card cream" style={{ padding: "12px 14px", display: "flex", alignItems: "center", gap: 10 }} role="status">
          <span style={{ fontSize: 15, fontWeight: 600 }}>Estimating…</span>
        </div>
      ) : null}
      {err && !open ? <p className="err">{err}</p> : null}

      {held ? (
        <div className="card" style={{ padding: 16, display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 14, border: "2px solid var(--kingfisher)" }}>
          <p style={{ fontSize: 17, fontWeight: 700, lineHeight: 1.4 }}>No signal. The photo stays on your phone and gets read later.</p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={held.photo} alt="Your food" style={{ width: "100%", maxHeight: 220, objectFit: "cover", borderRadius: 12 }} />
          <label style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span className="ln" style={{ flex: 1 }}>You had</span>
            <input className="fld" inputMode="decimal" aria-label="Grams eaten" placeholder="Weight" value={held.grams} onChange={(e) => setHeld({ ...held, grams: e.target.value })} style={{ width: 120 }} />
            <span className="ln">g</span>
          </label>
          <label style={{ display: "block" }}>
            <span className="flab">Name (optional)</span>
            <input className="fld" value={held.name} onChange={(e) => setHeld({ ...held, name: e.target.value })} placeholder="Turkey slices" />
          </label>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" className="btn2" style={{ height: 50, flex: 1 }} onClick={() => { setHeld(null); setErr(null); }}>Cancel</button>
            <button type="button" className="btn" style={{ height: 50, flex: 2, boxShadow: "none" }} onClick={savePhoto}>Keep photo</button>
          </div>
        </div>
      ) : null}
      {!open && !held ? <HeldPhotos day={day} /> : null}
      {!open && !held ? <HeldMeals day={day} /> : null}

      {out ? (
        <>
          <EatingOut day={day} kit={kit} online={online} onLog={logOut} onHeld={() => setOut(false)} />
          <button type="button" className="btn2" onClick={() => setOut(false)} style={{ height: 50, width: "100%" }}>Cancel</button>
        </>
      ) : null}

      {!onDone && draft && draft.source === "manual" && !draft.name ? (
        <Link prefetch={false} href={`/food/add/drink${day ? `?day=${day}` : ""}`} style={{ ...blueBtn, textDecoration: "none" }}>
          <IconGlass size={20} />Logging a drink instead?
        </Link>
      ) : null}
      {draft ? (
        <>
          {recipeOf ? <button type="button" disabled={busy === "log"} onClick={() => remake(recipeOf)} style={{ ...blueBtn, width: "100%" }}>Change the ingredients</button> : null}
          <Portion draft={draft} onChange={setDraft} saveIt={saveIt} onSaveIt={setSaveIt} busy={busy === "log"} onSubmit={submit} />
          {err ? <p className="err" role="alert">{err}</p> : null}
          <button type="button" className="btn2" disabled={busy === "log"} onClick={() => { setDraft(null); setErr(null); setPhoto(null); }} style={{ height: 50, width: "100%" }}>
            Cancel
          </button>
        </>
      ) : null}

      {open || (q.trim() && !shown.length) ? null : <section className="card" aria-label="Saved foods" style={{ padding: 0 }}>
        <div style={{ padding: "16px 16px 0", display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12 }}>
          <h2 className="sec">{q.trim() ? "Matching saved foods" : "Saved foods"}</h2>
        </div>
        <div style={{ padding: "0 16px 12px" }}>
          {shown.length ? (
            <div className="list">
              {shown.map((s) => {
                const m = scale(s.label, s.lastAmount ?? (s.label.baseG ?? 1));
                const amt = portionText(s.label, s.lastAmount ?? (s.label.baseG ?? 1));
                return (
                  <div key={s.id} data-saved={s.id} className="li" style={{ gap: 10 }}>
                    <button type="button" disabled={!!busy} onClick={() => tapSaved(s)}
                      aria-label={manage ? `Remove ${s.name} from saved foods` : `Choose how much ${s.name}`}
                      style={{ flexGrow: 1, minWidth: 0, display: "flex", alignItems: "center", gap: 10, background: "none", border: 0, padding: 0, textAlign: "left", cursor: "pointer", font: "inherit", color: "inherit" }}>
                      <span style={{ flexGrow: 1, minWidth: 0 }}>
                        <span className="t" style={{ display: "block", fontSize: 16, lineHeight: 1.3 }}>{s.name}</span>
                        <span className="s" style={{ display: "block" }}>{busy === `saved-${s.id}` ? "Logging…" : `${amt ? `${amt} · ` : ""}${Math.round(m.protein_g)} g protein`}</span>
                      </span>
                      <span className="v">{m.kcal} kcal</span>
                    </button>
                    <button type="button" disabled={!!busy} onClick={() => (manage ? tapSaved(s) : quickSaved(s))}
                      aria-label={manage ? `Remove ${s.name} from saved foods` : `Log ${amt ?? "one"} ${s.name} now`}
                      style={{ width: 48, height: 48, borderRadius: 10, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 22, fontWeight: 700, border: 0, cursor: "pointer",
                        background: manage ? "var(--tint-crimson)" : "#1b6f89", color: manage ? "var(--bad-text)" : "#fff" }}>{manage ? "×" : "+"}</button>
                  </div>
                );
              })}
            </div>
          ) : q.trim() ? (
            <p className="cap" style={{ paddingTop: 12 }}>No saved food matches.</p>
          ) : (
            <p className="cap" style={{ paddingTop: 12 }}>Your shake and repeat foods go here. Log a food and tick &ldquo;Save for next time&rdquo;.</p>
          )}
          {!q.trim() && saved.length > shown.length ? (
            <button type="button" className="btn2" onClick={() => setShowAll(true)} style={{ width: "100%", marginTop: 8 }}>Show all {saved.length}</button>
          ) : null}
          {saved.length ? (
            <div style={{ display: "flex", justifyContent: "flex-end", paddingTop: 4 }}>
              <button type="button" onClick={() => setManage((m) => !m)} className="pill">{manage ? "Done removing" : "Remove saved foods"}</button>
            </div>
          ) : null}
        </div>
      </section>}

      {!open && online && q.trim() ? (
        <button type="button" disabled={!!busy} onClick={onDescribe}
          style={shown.length
            ? { ...blueBtn, width: "100%", background: "transparent", border: "2px solid var(--tint-blue)", justifyContent: "flex-start", padding: "0 16px" }
            : { ...blueBtn, width: "100%", justifyContent: "flex-start", padding: "0 16px" }}>
          <IconSearch size={20} /><span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{shown.length ? "Not here? " : ""}Estimate &ldquo;{q.trim()}&rdquo;</span>
        </button>
      ) : null}

      {added.length && !open ? (
        <div className="dock">
          <div role="status" aria-live="polite" className="card" style={{ padding: 8, display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 6, border: "2px solid var(--kingfisher)" }}>
            <p style={{ display: "flex", gap: 10, fontSize: 16, fontWeight: 600, color: "var(--navy)", padding: "2px 8px 0" }}>
              <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>✓ {added[added.length - 1].name}</span>
              <span className="num" style={{ flexShrink: 0 }}>{Math.round(added[added.length - 1].kcal)} kcal</span>
            </p>
            <button type="button" className="btn" onClick={finish} style={{ background: "#1b6f89", borderColor: "#1b6f89", color: "#fff", minWidth: 0, whiteSpace: "nowrap", overflow: "hidden" }}>
              Done · {added.length} added · {Math.round(added.reduce((t, a) => t + a.kcal, 0)).toLocaleString("en-US")} kcal
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

const blueBtn = { font: "inherit", height: 52, borderRadius: 14, border: 0, background: "var(--tint-blue)", color: "var(--kingfisher-text)", display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
  fontSize: 17, fontWeight: 700, cursor: "pointer" } as const;
