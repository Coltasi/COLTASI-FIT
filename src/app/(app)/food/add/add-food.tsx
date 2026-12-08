"use client";

import { useEffect, useLayoutEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { IconGlass, IconCamera, IconImage, IconPen, IconSearch, IconX } from "@/components/icons";
import { deleteSaved, estimateFood, logFood, logSaved } from "../actions";
import { Portion, type Draft, draftLabel, draftAmount, labelKey } from "./portion";
import { macroLine, portionText, scale, type Label } from "@/lib/portion";

export type Saved = { id: string; name: string; label: Label; lastAmount: number | null };
const str = (n: number | null | undefined) => (n == null ? "" : String(n));
const blank: Draft = { name: "", kcal: "", protein: "", carbs: "", fat: "", per: "100g", packG: "", amount: "", source: "manual" };

/** Shrinks a phone photo to at most `max` px on the long side and returns a JPEG data URL. */
async function shrinkToDataUrl(file: File, max = 1024): Promise<string> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * scale);
  c.height = Math.round(bmp.height * scale);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.8);
}

export function AddFood({ day, back, saved }: { day: string; back: string; saved: Saved[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [photo, setPhoto] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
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
  const [, startTransition] = useTransition();
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  // Everything logged while on this screen. You stay here to add more; Done goes back to Food.
  const [added, setAdded] = useState<{ name: string; kcal: number; protein: number }[]>([]);
  // Scrolling after a log: the + you tapped stays put on screen (the Added card above it grows),
  // and after "Log it" you're taken back to the search box for the next food.
  const anchor = useRef<{ id: string; top: number } | null>(null);
  const toSearch = useRef(false);
  useLayoutEffect(() => {
    if (anchor.current) {
      const el = document.querySelector(`[data-saved="${anchor.current.id}"]`);
      if (el) window.scrollBy(0, el.getBoundingClientRect().top - anchor.current.top);
      anchor.current = null;
    }
    if (toSearch.current) {
      toSearch.current = false;
      searchRef.current?.scrollIntoView({ block: "start" });
    }
  }, [added]);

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
    setDraft(null); setQ(""); setPhoto(null); setSaveIt(true); setErr(null);
    // Stay where you are: no jump back to the top after each entry.
    router.refresh();
  };
  const finish = () => { router.push(back); router.refresh(); };

  async function tapSaved(s: Saved) {
    if (manage) {
      if (!confirm(`Remove ${s.name} from saved foods?`)) return;
      startTransition(() => deleteSaved(s.id).then(() => router.refresh()));
      return;
    }
    const l = s.label;
    setErr(null);
    const d: Draft = { name: s.name, kcal: str(l.kcal), protein: str(l.protein_g), carbs: str(l.carbs_g), fat: str(l.fat_g), per: l.baseG ? "100g" : "pack",
      baseG: l.baseG, packG: str(l.packG), amount: str(s.lastAmount ?? (l.baseG ?? 1)), source: "saved", savedId: s.id };
    setDraft({ ...d, orig: labelKey(d) });
  }

  /** The + on a saved food: log the same amount as last time, in one tap. */
  async function quickSaved(s: Saved) {
    setBusy(`saved-${s.id}`); setErr(null);
    const r = await logSaved(s.id, day);
    setBusy(null);
    const m = scale(s.label, s.lastAmount ?? (s.label.baseG ?? 1));
    if (r.error) { setErr(r.error); return; }
    const el = document.querySelector(`[data-saved="${s.id}"]`);
    anchor.current = el ? { id: s.id, top: el.getBoundingClientRect().top } : null;
    logged(s.name, m.kcal, m.protein_g);
  }

  async function onPhoto(f: File | undefined) {
    if (!f) return;
    setErr(null); setBusy("estimate");
    try {
      const url = await shrinkToDataUrl(f);
      setPhoto(url);
      const r = await estimateFood({ photo: url, text: desc });
      if ("error" in r) { setErr(r.error); setDraft({ ...blank, name: desc || "Meal" }); }
      else setDraft(fromEstimate(r, "photo"));
    } catch { setErr("Couldn't open that photo."); }
    setBusy(null);
  }

  async function onDescribe() {
    if (!desc.trim()) { setErr("Type what you ate in the search box first."); return; }
    setErr(null); setBusy("estimate");
    const r = await estimateFood({ photo, text: desc });
    setBusy(null);
    if ("error" in r) { setErr(r.error); setDraft({ ...blank, name: desc.slice(0, 60) }); }
    else setDraft(fromEstimate(r, photo ? "photo" : "text"));
  }

  /** Estimates come back per 100 g. From a photo you weigh it, so grams start empty; from a description we use the guess. */
  function fromEstimate(e: { name: string; kcal: number; protein_g: number; carbs_g: number | null; fat_g: number | null; grams: number | null; note?: string | null; fromLabel?: boolean }, source: "photo" | "text"): Draft {
    setSaveIt(true);
    return { name: e.name, kcal: str(e.kcal), protein: str(e.protein_g), carbs: str(e.carbs_g), fat: str(e.fat_g), per: "100g", baseG: 100, packG: "",
      amount: source === "text" ? str(e.grams) : "", source, note: e.note, fromLabel: e.fromLabel, guessG: e.grams };
  }

  async function submit() {
    if (!draft) return;
    const label = draftLabel(draft), amount = draftAmount(draft);
    if (!draft.name.trim()) { setErr("Give it a name."); return; }
    if (!label) { setErr("Enter the calories."); return; }
    if (!amount) { setErr(draft.per === "100g" ? "Enter how many grams you had." : "Pick how much you had."); return; }
    setBusy("log"); setErr(null);
    const m = scale(label, amount);
    // A saved food logged as it was: quick path. Changed before logging: log the new numbers and update the saved food.
    const r = draft.savedId && draft.orig === labelKey(draft)
      ? await logSaved(draft.savedId, day, amount)
      : await logFood({ day, name: draft.name, ...m, portion: portionText(label, amount), source: draft.source === "saved" ? "saved" : draft.source, save: saveIt || draft.savedId ? { label, amount } : null });
    setBusy(null);
    if (r.error) { setErr(r.error); return; }
    toSearch.current = true;
    logged(draft.name.trim(), m.kcal, m.protein_g);
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {added.length ? (
        <section className="card" role="status" aria-live="polite" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10, border: "2px solid var(--navy)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12 }}>
            <p className="sec">Added {added.length === 1 ? "1 item" : `${added.length} items`}</p>
            <p className="num" style={{ fontSize: 17 }}>{Math.round(added.reduce((t, a) => t + a.kcal, 0)).toLocaleString("en-US")} kcal · {Math.round(added.reduce((t, a) => t + a.protein, 0))} g protein</p>
          </div>
          {added.map((a, i) => (
            <p key={i} style={{ display: "flex", justifyContent: "space-between", gap: 12, fontSize: 16 }}>
              <span style={{ fontWeight: 600 }}>✓ {a.name}</span><span className="num">{Math.round(a.kcal)} kcal</span>
            </p>
          ))}
          <p className="cap">Keep adding, or tap Done when you&apos;re finished.</p>
        </section>
      ) : null}
      <div style={{ position: "relative" }}>
        <span aria-hidden="true" style={{ position: "absolute", left: 14, top: "50%", transform: "translateY(-50%)", color: "var(--rust)", display: "flex" }}><IconSearch size={20} /></span>
        <input className="fld" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search or describe a meal" aria-label="Search saved foods or describe a meal"
          onKeyDown={(e) => { if (e.key === "Enter" && q.trim() && !shown.length) { e.preventDefault(); onDescribe(); } }}
          style={{ paddingLeft: 44, paddingRight: q ? 52 : undefined, border: "2px solid var(--rust)", width: "100%", scrollMarginTop: 16 }} ref={searchRef} />
        {q ? (
          <button type="button" aria-label="Clear search" onClick={() => { setQ(""); setErr(null); searchRef.current?.focus(); }}
            style={{ position: "absolute", right: 4, top: "50%", transform: "translateY(-50%)", width: 44, height: 44, border: 0, borderRadius: 10, background: "transparent", color: "var(--muted)", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}>
            <IconX size={22} />
          </button>
        ) : null}
      </div>

      {!q.trim() ? (
        <div style={{ display: "grid", gap: 10 }}>
          <button type="button" className="btn" disabled={!!busy} onClick={() => cameraRef.current?.click()} style={{ height: 56, width: "100%", gap: 10 }}>
            <IconCamera size={22} />Take a photo
          </button>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0,1fr))", gap: 10 }}>
            <button type="button" disabled={!!busy} onClick={() => galleryRef.current?.click()} style={blueBtn}>
              <IconImage size={20} />Gallery
            </button>
            <button type="button" disabled={!!busy} onClick={() => { setErr(null); setSaveIt(true); setDraft(blank); }} style={blueBtn}>
              <IconPen size={18} />Type it in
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
      {err ? <p className="err">{err}</p> : null}

      {draft && draft.source === "manual" && !draft.name ? (
        <Link prefetch={false} href={`/food/add/drink${day ? `?day=${day}` : ""}`} style={{ ...blueBtn, textDecoration: "none" }}>
          <IconGlass size={20} />Logging a drink instead?
        </Link>
      ) : null}
      {draft ? (
        <Portion draft={draft} onChange={setDraft} saveIt={saveIt} onSaveIt={setSaveIt} busy={busy === "log"} onSubmit={submit} />
      ) : null}

      {q.trim() && !shown.length ? null : <section className="card" aria-label="Saved foods" style={{ padding: 0 }}>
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
                        <span className="s" style={{ display: "block" }}>{busy === `saved-${s.id}` ? "Logging…" : `${amt ? `${amt} · ` : ""}${macroLine(m)}`}</span>
                      </span>
                      <span className="v">{m.kcal} kcal</span>
                    </button>
                    <button type="button" disabled={!!busy} onClick={() => (manage ? tapSaved(s) : quickSaved(s))}
                      aria-label={manage ? `Remove ${s.name} from saved foods` : `Log ${amt ?? "one"} ${s.name} now`}
                      style={{ width: 44, height: 44, borderRadius: 10, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 22, fontWeight: 700, border: 0, cursor: "pointer",
                        background: manage ? "var(--tint-crimson)" : "var(--kingfisher)", color: manage ? "var(--crimson)" : "#fff" }}>{manage ? "×" : "+"}</button>
                  </div>
                );
              })}
            </div>
          ) : q.trim() ? (
            <p className="cap" style={{ paddingTop: 12 }}>No saved food matches. Tap Estimate above.</p>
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

      {q.trim() ? (
        <button type="button" disabled={!!busy} onClick={onDescribe}
          style={shown.length
            ? { ...blueBtn, width: "100%", background: "transparent", border: "2px solid var(--tint-blue)", justifyContent: "flex-start", padding: "0 16px" }
            : { ...blueBtn, width: "100%", justifyContent: "flex-start", padding: "0 16px" }}>
          <IconSearch size={20} /><span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{shown.length ? "Not here? " : ""}Estimate &ldquo;{q.trim()}&rdquo;</span>
        </button>
      ) : null}

      {added.length && !draft ? (
        <div className="dock">
          <button type="button" className="btn" onClick={finish}>Done · {added.length} added</button>
        </div>
      ) : null}
    </div>
  );
}

const blueBtn = { font: "inherit", height: 52, borderRadius: 14, border: 0, background: "var(--tint-blue)", color: "var(--kingfisher-text)", display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
  fontSize: 17, fontWeight: 700, cursor: "pointer" } as const;
