"use client";

import { useState, type FormEvent } from "react";
import { SCALES, SIDE_EFFECTS, needsSupport, toFive, type CheckInRow, type ScaleKey } from "@/lib/mind";
import { useSave } from "@/lib/offline/use-save";

/** Worst to best. For anxiety and low mood the order flips, so a calm 1 is green. */
const SHADES = ["var(--crimson)", "var(--ember)", "var(--kingfisher)", "color-mix(in srgb, var(--jade) 80%, #fff)", "var(--jade)"];

/** One score: five colour-coded buttons, the meaning of each end underneath. */
export function Scale({ k, label, lo, hi, value, onChange }: { k: ScaleKey; label: string; lo: string; hi: string; value: number | null; onChange: (v: number) => void }) {
  const goodHigh = SCALES.find((s) => s.k === k)!.goodHigh;
  const picked = value == null ? null : toFive(value);
  return (
    <div role="group" aria-label={label} style={{ display: "grid", gap: 8, padding: "6px 0" }}>
      <span style={{ fontSize: 17, fontWeight: 700 }}>{label}</span>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(5, minmax(0,1fr))", gap: 6 }}>
        {[1, 2, 3, 4, 5].map((n) => {
          const c = SHADES[goodHigh ? n - 1 : 5 - n], on = picked === n;
          return (
            // Tapping the picked number again keeps the stored score (an older 7 stays a 7).
            <button key={n} type="button" aria-pressed={on} onClick={() => { if (!on) onChange(n * 2); }}
              style={{ minHeight: 52, borderRadius: 12, fontSize: 19, fontWeight: 800, cursor: "pointer", fontFamily: "inherit",
                background: on ? c : `color-mix(in srgb, ${c} 16%, var(--surface))`, color: on ? "#fff" : "var(--navy)", border: `2px solid ${on ? c : "transparent"}` }}>
              {n}
            </button>
          );
        })}
      </div>
      <span style={{ display: "flex", justifyContent: "space-between", fontSize: 15, color: "var(--muted)" }}><span>{lo}</span><span>{hi}</span></span>
    </div>
  );
}

export function CheckInForm({ day, initial, onDone, dock = "dock no-tabs" }: { day: string; initial: CheckInRow | null; onDone?: (support: boolean) => void; dock?: string }) {
  const { save, pending, error } = useSave(onDone);
  const [vals, setVals] = useState<Record<ScaleKey, number | null>>(() =>
    Object.fromEntries(SCALES.map((s) => [s.k, initial ? (initial[s.k] as number | null) : null])) as Record<ScaleKey, number | null>);
  const [breath, setBreath] = useState(initial?.breathwork ?? false);
  const [journal, setJournal] = useState(initial?.journaling ?? false);
  const initialOther = (initial?.side_effects ?? []).filter((s) => !SIDE_EFFECTS.includes(s));
  const [effects, setEffects] = useState<string[]>((initial?.side_effects ?? []).filter((s) => SIDE_EFFECTS.includes(s)));
  const [other, setOther] = useState<string>(initialOther.join(", "));
  const [showOther, setShowOther] = useState(initialOther.length > 0);
  const missing = SCALES.filter((s) => s.k !== "sex_drive" && vals[s.k] == null).length;

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (missing) return;
    const notes = String(new FormData(e.currentTarget).get("notes") ?? "").trim().slice(0, 2000) || null;
    const side_effects = [...effects, ...(showOther ? other.split(",").map((o) => o.trim()).filter(Boolean) : [])];
    const mind = {
      mood: vals.mood!, energy: vals.energy!, anxiety: vals.anxiety!, depression: vals.depression!, appetite: vals.appetite!, sex_drive: vals.sex_drive,
      breathwork: breath, journaling: journal, side_effects, notes,
    };
    const support = needsSupport(mind);
    void save({ a: "mindCheckin", day, mind }, support ? "/mind?support=1" : "/mind?saved=1", support ? "/log/live?view=mind&support=1" : "/log/live?view=mind", support);
  };

  return (
    <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 16 }}>

      <section className="card" style={{ padding: "12px 16px", display: "grid", gap: 6 }}>
        <p className="cap">Drag each slider. Green is a good reading, red is a rough one. Sex drive is optional.</p>
        {SCALES.map((s) => (
          <Scale key={s.k} k={s.k} label={s.l} lo={s.lo} hi={s.hi} value={vals[s.k]} onChange={(v) => setVals((x) => ({ ...x, [s.k]: v }))} />
        ))}
      </section>

      <section className="card" style={{ padding: 16, display: "grid", gap: 4 }}>
        <p className="sec" style={{ marginBottom: 4 }}>Today, did you…</p>
        {([["Do breathwork", breath, setBreath], ["Journal", journal, setJournal]] as const).map(([l, on, set]) => (
          <div key={l} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", minHeight: 52 }}>
            <span style={{ fontSize: 17, fontWeight: 700 }}>{l}</span>
            <button type="button" className={`sw${on ? " on" : ""}`} role="switch" aria-checked={on} aria-label={l} onClick={() => set(!on)}><span /></button>
          </div>
        ))}
      </section>

      <section className="card" style={{ padding: 16, display: "grid", gap: 12 }}>
        <p className="sec">Side effects</p>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {SIDE_EFFECTS.map((e) => {
            const on = effects.includes(e);
            return <button key={e} type="button" aria-pressed={on} className={`chip${on ? " on" : ""}`} onClick={() => setEffects(on ? effects.filter((x) => x !== e) : [...effects, e])}>{e}</button>;
          })}
          <button type="button" aria-pressed={showOther} className={`chip${showOther ? " on" : ""}`} onClick={() => setShowOther(!showOther)}>+ Other</button>
        </div>
        {showOther ? <input className="fld" value={other} onChange={(e) => setOther(e.target.value)} placeholder="What else? Separate with commas" maxLength={120} /> : null}
      </section>

      <label className="card" style={{ padding: 16, display: "grid", gap: 6 }}>
        <span className="sec">Notes</span>
        <span className="cap">Private. Never sent to the Coach or the weekly email.</span>
        <textarea name="notes" className="fld" defaultValue={initial?.notes ?? ""} maxLength={2000} placeholder="Anything on your mind" />
      </label>

      {error ? <p className="err">{error}</p> : null}
      <div className={dock}><div><button className="btn" type="submit" disabled={pending || missing > 0}>
        {pending ? "Saving…" : missing ? `Set ${missing} more slider${missing === 1 ? "" : "s"}` : "Save check-in"}
      </button></div></div>
    </form>
  );
}
