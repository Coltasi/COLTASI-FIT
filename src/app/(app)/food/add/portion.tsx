"use client";

import { useEffect, useRef } from "react";
import { FRACTIONS, fractionLabel, kcalMismatch, macroLine, scale, type Label, type Unit } from "@/lib/portion";

/** A food being logged: the label's numbers (as typed) and how much of it was eaten. */
export type Draft = {
  name: string; kcal: string; protein: string; carbs: string; fat: string;
  /** "100g": numbers are per 100 g (or `baseG` g) and you eat grams. "pack": numbers are for one pack or serving. */
  per: "100g" | "pack";
  /** Grams the numbers are for in "100g" mode, when a saved food uses something other than 100. */
  baseG?: number | null;
  /** Grams or millilitres. Missing = grams. */
  unit?: Unit;
  packG: string;
  /** Grams in "100g" mode, packs/servings in "pack" mode. */
  amount: string;
  source: "manual" | "photo" | "text" | "barcode" | "saved";
  note?: string | null;
  /** The photo estimate read a printed label (vs guessing from the food). */
  fromLabel?: boolean;
  /** The estimate's guess at the grams shown, as a hint next to the grams box. */
  guessG?: number | null;
  /** Set when logging from a saved food. Its label can still be changed before logging; changes update the saved food. */
  savedId?: string;
  /** The saved food's label as it was when tapped, to tell whether anything was changed. */
  orig?: string;
};

const num = (v: string) => {
  const n = Number(v.replace(",", ".").trim());
  return v.trim() && Number.isFinite(n) ? n : null;
};

/** The label as numbers, or null until calories are filled in. */
export function draftLabel(d: Draft): Label | null {
  const kcal = num(d.kcal);
  if (kcal == null) return null;
  const pack = num(d.packG);
  return {
    kcal, protein_g: num(d.protein) ?? 0, carbs_g: num(d.carbs), fat_g: num(d.fat),
    baseG: d.per === "100g" ? (d.baseG ?? 100) : null,
    packG: pack && pack > 0 ? pack : null,
    unit: d.unit ?? "g",
  };
}

/** The parts of a draft that make up the food itself (not how much was eaten). */
export const labelKey = (d: Draft) => JSON.stringify([d.name.trim(), d.kcal, d.protein, d.carbs, d.fat, d.per, d.baseG ?? null, d.packG, d.unit ?? "g"]);

export function draftAmount(d: Draft) {
  const a = num(d.amount);
  return a && a > 0 && a <= 5000 ? a : null;
}

const fmt = (n: number) => String(Math.round(n * 10) / 10);

export function Portion({ draft: d, onChange, saveIt, onSaveIt, busy, onSubmit }: {
  draft: Draft; onChange: (d: Draft) => void; saveIt: boolean; onSaveIt: (v: boolean) => void; busy: boolean; onSubmit: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const set = (patch: Partial<Draft>) => onChange({ ...d, ...patch });
  const label = draftLabel(d);
  const amount = draftAmount(d);
  const eaten = label && amount ? scale(label, amount) : null;
  const pack = num(d.packG);
  const saved = !!d.savedId;
  const grams = d.per === "100g";
  const unit = d.unit ?? "g";

  // Saved foods are tapped at the top of the screen: bring this panel into view.
  const key = d.savedId ?? d.source;
  useEffect(() => { ref.current?.scrollIntoView({ behavior: "smooth", block: "start" }); }, [key]);
  // From a photo, go straight to the grams box so you can type what the scale says.
  const gramsRef = useRef<HTMLInputElement>(null);
  useEffect(() => { if (d.source === "photo" && !d.amount) gramsRef.current?.focus({ preventScroll: true }); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Quick picks: parts of the pack in grams mode (needs the pack weight), otherwise parts of a pack/serving. */
  const picks = grams
    ? (pack ? FRACTIONS.filter((f) => f.v <= 1).map((f) => ({ l: f.v === 1 ? "All" : f.l, v: Math.round(pack * f.v) })) : [])
    : FRACTIONS.map((f) => ({ l: f.l, v: f.v }));
  const picked = (v: number) => amount != null && Math.abs(amount - v) < (grams ? 0.5 : 0.005);

  return (
    <div ref={ref} className="card" style={{ padding: 16, display: "grid", gap: 14, border: "2px solid var(--navy)", scrollMarginTop: 16 }}>
      {d.source === "photo" || d.source === "text" ? (
        <p style={{ fontSize: 15, display: "flex", gap: 8, alignItems: "flex-start" }}><span><b>{d.fromLabel ? "Read from the label." : "Estimated, not from a label: check it."}</b> {d.note ? `${d.note} ` : ""}{d.source === "photo" ? "Weigh it and enter the grams below." : ""}</span></p>
      ) : null}

      {saved ? (
        <p className="cap" style={{ fontSize: 15 }}>Saved food. Change anything below before logging; changes also update the saved version.</p>
      ) : null}
      {(
        <>
          <label style={{ display: "block" }}>
            <span className="flab">Name</span>
            <input className="fld" value={d.name} onChange={(e) => set({ name: e.target.value })} placeholder="Turkey slices" />
          </label>

          <div style={{ display: "grid", gap: 8 }}>
            <span className="flab" style={{ margin: 0 }}>Nutrition on the label</span>
            <div className="segc" role="group" aria-label="Label numbers are for">
              <button type="button" className={grams ? "on" : ""} aria-pressed={grams}
                onClick={() => { if (!grams) set({ per: "100g", amount: pack ? fmt(pack) : "" }); }}>Per 100 {unit} (label)</button>
              <button type="button" className={!grams ? "on" : ""} aria-pressed={!grams}
                onClick={() => { if (grams) set({ per: "pack", amount: "1" }); }}>Per pack or serving</button>
            </div>
            {grams ? (
              <div className="segc" role="group" aria-label="Measured in">
                {(["g", "ml"] as const).map((u) => (
                  <button key={u} type="button" className={unit === u ? "on" : ""} aria-pressed={unit === u} onClick={() => set({ unit: u })}>
                    {u === "g" ? "Grams (g)" : "Millilitres (ml)"}
                  </button>
                ))}
              </div>
            ) : null}
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <Num label="Energy" unit="kcal" value={d.kcal} onChange={(v) => set({ kcal: v })} numeric />
              <Num label="Fat" unit="g" value={d.fat} onChange={(v) => set({ fat: v })} />
              <Num label="Carbohydrate" unit="g" value={d.carbs} onChange={(v) => set({ carbs: v })} />
              <Num label="Protein" unit="g" value={d.protein} onChange={(v) => set({ protein: v })} />
            </div>
            {label && kcalMismatch(label) != null ? (
              <p role="alert" style={{ fontSize: 15, fontWeight: 600, color: "var(--rust)", lineHeight: 1.4 }}>
                These don&apos;t add up: fat, carbs and protein come to about {kcalMismatch(label)} kcal, not {label.kcal}. Check the numbers against the label.
              </p>
            ) : null}
            {grams ? (
              <Num label="Pack size" unit={unit} value={d.packG} onChange={(v) => set({ packG: v })} />
            ) : null}
          </div>
        </>
      )}

      <div style={{ display: "grid", gap: 8 }}>
        <span className="flab" style={{ margin: 0 }}>How much did you have?</span>
        {grams ? (
          <label style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <input ref={gramsRef} className="fld" inputMode="decimal" aria-label={unit === "ml" ? "Millilitres had" : "Grams eaten"} placeholder={unit === "ml" ? "Amount" : "Weight"} value={d.amount} onChange={(e) => set({ amount: e.target.value })} style={{ width: 120 }} />
            <span className="ln">{unit}</span>
            {d.guessG && !d.amount ? <span className="cap" style={{ fontSize: 15 }}>Looks like about {Math.round(d.guessG)} {unit}</span> : null}
          </label>
        ) : null}
        {picks.length ? (
          <>
            {grams ? <span className="cap" style={{ fontSize: 15 }}>Or part of the {fmt(pack!)} {unit} pack</span> : null}
            <div role="group" aria-label={grams ? "Part of the pack" : "Packs or servings"}
              style={{ display: "grid", gridTemplateColumns: `repeat(${grams ? picks.length : 4}, minmax(0, 1fr))`, gap: 8 }}>
              {picks.map((p) => (
                <button key={p.l} type="button" className={`chip${picked(p.v) ? " on" : ""}`} aria-pressed={picked(p.v)}
                  style={{ justifyContent: "center", padding: 0, fontSize: 17 }} onClick={() => set({ amount: String(p.v) })}>{p.l}</button>
              ))}
            </div>
          </>
        ) : grams ? <span className="cap" style={{ fontSize: 15 }}>Add the pack size above to pick ⅓, ½ and so on.</span> : null}
      </div>

      <div role="status" style={{ background: "var(--tint-neutral)", borderRadius: 12, padding: "12px 14px" }}>
        {eaten ? (
          <>
            <p style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "baseline" }}>
              <span className="ln">You had {grams ? `${fmt(amount!)} ${unit}` : `${fractionLabel(amount!)} ${amount! > 1 ? "packs" : "pack"}`}</span>
              <span className="num" style={{ fontSize: 20, fontWeight: 800 }}>{eaten.kcal} kcal</span>
            </p>
            <p className="cap" style={{ marginTop: 2 }}>{macroLine(eaten)}</p>
          </>
        ) : (
          <p className="cap">{label ? "Enter how much you had to see the totals." : "Fill in the calories to see the totals."}</p>
        )}
      </div>

      {saved ? null : (
        <label style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 15, fontWeight: 600 }}>
          <input type="checkbox" checked={saveIt} onChange={(e) => onSaveIt(e.target.checked)} style={{ width: 20, height: 20 }} />
          Save for next time
        </label>
      )}
      <button type="button" className="btn" style={{ height: 50, boxShadow: "none" }} disabled={busy} onClick={onSubmit}>
        {busy ? "Logging…" : "Log it"}
      </button>
    </div>
  );
}

/** One nutrition-label row: name on the left, the number box and unit on the right. */
function Num({ label, unit, value, onChange, numeric }: { label: string; unit: string; value: string; onChange: (v: string) => void; numeric?: boolean }) {
  return (
    <label style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, minHeight: 52 }}>
      <span style={{ fontSize: 17, fontWeight: 700, color: "var(--navy)" }}>{label}</span>
      <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <input className="fld" inputMode={numeric ? "numeric" : "decimal"} value={value} onChange={(e) => onChange(e.target.value)} style={{ width: 110, textAlign: "right" }} />
        <span style={{ fontSize: 16, color: "var(--muted)", width: 34 }}>{unit}</span>
      </span>
    </label>
  );
}
