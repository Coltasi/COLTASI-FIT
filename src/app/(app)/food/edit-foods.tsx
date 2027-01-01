"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { enqueue, flushFood } from "@/lib/offline/outbox";
import { numbersProblem } from "@/lib/food-shared";
import type { FoodEdit } from "@/lib/offline/types";

const g1 = (v: number | string | null) => (v == null ? "" : String(Math.round(Number(v) * 10) / 10));
const n = (v: string) => { const x = Number(v.replace(",", ".").trim()); return v.trim() && Number.isFinite(x) ? x : null; };
const r1 = (x: number) => Math.round(x * 10) / 10;

type Item = {
  id: string; name: string; kcal: number; protein_g: number; carbs_g: number | null; fat_g: number | null; fiber_g?: number | null; portion: string | null;
  saved_foods?: { kcal: number; protein_g: number; carbs_g: number | null; fat_g: number | null; fiber_g?: number | null; base_g: number | null; unit?: string | null } | null;
};
/** "g": edit the grams and the per-100 g label (EU order); totals follow. "total": the entry has no weight, edit its totals. */
type Row = { id: string; name: string; mode: "g" | "total"; unit: "g" | "ml"; grams: string; kcal: string; fat: string; carbs: string; fiber: string; protein: string; day: string; remove: boolean };

const GRAMS = /^(\d+(?:[.,]\d+)?)\s*(g|ml)$/;

/** Builds the editable row: weighed entries get their per-100 g label back (from the saved food, or worked out from the totals). */
function toRow(r: Item, day: string): Row {
  const m = r.portion?.match(GRAMS);
  const grams = m ? Number(m[1].replace(",", ".")) : null;
  const unit: "g" | "ml" = m?.[2] === "ml" ? "ml" : "g";
  if (grams && grams > 0) {
    const sf = r.saved_foods;
    const base = sf?.base_g ? Number(sf.base_g) : null;
    // Saved food stored per X g: use its exact label. Otherwise back out per 100 g from what was logged.
    const per = (v: number | null, sv: number | null | undefined) =>
      base && sv != null ? (Number(sv) * 100) / base : v == null ? null : (Number(v) * 100) / grams;
    return { id: r.id, name: r.name, mode: "g", unit, grams: g1(grams), day, remove: false,
      kcal: g1(Math.round(per(r.kcal, sf?.kcal) ?? 0)), fat: g1(per(r.fat_g, sf?.fat_g)), carbs: g1(per(r.carbs_g, sf?.carbs_g)), fiber: g1(per(r.fiber_g ?? null, sf?.fiber_g)), protein: g1(per(r.protein_g, sf?.protein_g)) };
  }
  return { id: r.id, name: r.name, mode: "total", unit: "g", grams: "", day, remove: false, kcal: String(r.kcal), fat: g1(r.fat_g), carbs: g1(r.carbs_g), fiber: g1(r.fiber_g ?? null), protein: g1(r.protein_g) };
}

/** What the row adds up to: per 100 g × grams, or the totals as typed. */
function totals(r: Row) {
  const f = r.mode === "g" ? (n(r.grams) ?? 0) / 100 : 1;
  const kcal = n(r.kcal), fat = n(r.fat), carbs = n(r.carbs), fiber = n(r.fiber), protein = n(r.protein);
  return { kcal: kcal == null ? NaN : Math.round(kcal * f), fat_g: fat == null ? null : r1(fat * f), carbs_g: carbs == null ? null : r1(carbs * f), fiber_g: fiber == null ? null : r1(fiber * f), protein_g: r1((protein ?? 0) * f) };
}

/** Edit one entry (or a whole day): grams and label for weighed food, totals otherwise; move it to another day or remove it. */
export function EditFoods({ items, day, today, min, exitHref, onExit }: { items: Item[]; day: string; today: string; min: string; exitHref: string; onExit?: () => void }) {
  const router = useRouter();
  const start = items.map((r) => toRow(r, day));
  const [rows, setRows] = useState<Row[]>(start);
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const set = (i: number, patch: Partial<Row>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const changed = rows.filter((r, i) => JSON.stringify(r) !== JSON.stringify(start[i]));

  async function save() {
    setErr(null);
    if (!changed.length) { if (onExit) onExit(); else router.push(exitHref); return; }
    for (const r of changed) if (!r.remove && r.mode === "g" && !(n(r.grams) && n(r.grams)! > 0)) { setErr(`${r.name}: enter the ${r.unit === "ml" ? "millilitres" : "grams"}.`); return; }
    const edits: FoodEdit[] = changed.map((r) => {
      const t = totals(r);
      return { id: r.id, name: r.name, kcal: t.kcal, protein_g: t.protein_g, carbs_g: t.carbs_g, fat_g: t.fat_g, fiber_g: t.fiber_g, day: r.day, remove: r.remove,
        ...(r.mode === "g" ? { portion: `${Math.round(n(r.grams)!)} ${r.unit}` } : {}) };
    });
    for (const e of edits) {
      if (e.remove) continue;
      const bad = !e.name.trim() ? "Every entry needs a name." : numbersProblem(e, e.name.trim())
        ?? (e.day > today || e.day < min ? `${e.name.trim()}: pick a day you can still edit.` : null);
      if (bad) { setErr(bad); return; }
    }
    setSaving(true);
    try { await enqueue({ a: "foodEdit", edits: edits.map((e) => ({ ...e, name: e.name.trim().slice(0, 80) })) }); }
    catch { setSaving(false); setErr("Couldn't save on this phone."); return; }
    if (onExit) { onExit(); return; }
    if (!(await flushFood())) { window.location.assign(exitHref.replace("/food", "/food/live")); return; }
    router.push(exitHref);
    router.refresh();
  }

  if (!items.length) return <p className="cap" style={{ fontSize: 15 }}>Nothing logged this day, so nothing to edit. Pick another day above.</p>;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {rows.map((r, i) => {
        const t = totals(r);
        const fld = (label: string, unit: string, key: "kcal" | "fat" | "carbs" | "fiber" | "protein", numeric = false) => (
          <label style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, minHeight: 52 }}>
            <span style={{ fontSize: 17, fontWeight: 700, color: "var(--navy)" }}>{label}</span>
            <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <input className="fld" inputMode={numeric ? "numeric" : "decimal"} value={r[key]} onChange={(e) => set(i, { [key]: e.target.value } as Partial<Row>)} style={{ width: 110, textAlign: "right" }} />
              <span style={{ fontSize: 16, color: "var(--muted)", width: 34 }}>{unit}</span>
            </span>
          </label>
        );
        return (
          <div key={r.id} className="card" style={{ padding: 14, display: "grid", gap: 12, border: "1.5px solid var(--ember)", opacity: r.remove ? 0.55 : 1 }}>
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <input className="fld" aria-label="Name" value={r.name} disabled={r.remove} onChange={(e) => set(i, { name: e.target.value })}
                style={{ flexGrow: 1, textDecoration: r.remove ? "line-through" : undefined }} />
              <button type="button" onClick={() => set(i, { remove: !r.remove })} aria-label={r.remove ? `Keep ${r.name}` : `Remove ${r.name}`}
                style={{ height: 50, padding: "0 14px", borderRadius: 12, border: "1.5px solid var(--rust)", background: r.remove ? "var(--rust)" : "transparent", color: r.remove ? "#fff" : "var(--ember-text)", fontWeight: 700, fontSize: 15, cursor: "pointer" }}>
                {r.remove ? "Undo" : "Remove"}
              </button>
            </div>
            {!r.remove ? (
              <>
                {r.mode === "g" ? (
                  <label style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <span className="ln" style={{ flex: 1 }}>You had</span>
                    <input className="fld" inputMode="decimal" aria-label={r.unit === "ml" ? "Millilitres had" : "Grams eaten"} value={r.grams} onChange={(e) => set(i, { grams: e.target.value })} style={{ width: 110 }} />
                    <span className="ln">{r.unit}</span>
                  </label>
                ) : null}
                <div style={{ display: "grid", gap: 8 }}>
                  <span className="flab" style={{ margin: 0 }}>{r.mode === "g" ? `Per 100 ${r.unit}, as on the label` : "Totals for this entry"}</span>
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    {fld("Energy", "kcal", "kcal", true)}{fld("Fat", "g", "fat")}{fld("Carbohydrate", "g", "carbs")}{fld("Fiber", "g", "fiber")}{fld("Protein", "g", "protein")}
                  </div>
                </div>
                {r.mode === "g" ? (
                  <div role="status" style={{ background: "var(--tint-neutral)", borderRadius: 12, padding: "12px 14px", display: "flex", justifyContent: "space-between", gap: 10, alignItems: "baseline" }}>
                    <span className="ln">Counts as</span>
                    <span className="num" style={{ fontSize: 18, fontWeight: 800 }}>{Number.isFinite(t.kcal) ? `${t.kcal} kcal` : "–"}</span>
                  </div>
                ) : null}
                <label><span className="flab" style={{ fontSize: 15 }}>Day</span>
                  <input className="fld" type="date" min={min} max={today} value={r.day} onChange={(e) => set(i, { day: e.target.value })} style={{ padding: "0 8px" }} /></label>
              </>
            ) : null}
          </div>
        );
      })}
      {err ? <p className="err">{err}</p> : null}
      <div className="dock"><div style={{ display: "flex", gap: 8 }}>
        <button type="button" className="btn2" style={{ height: 50, flex: 1 }} onClick={() => (onExit ? onExit() : router.push(exitHref))} disabled={saving}>Cancel</button>
        <button type="button" className="btn" style={{ height: 50, flex: 2, boxShadow: "none" }} onClick={save} disabled={saving}>
          {saving ? "Saving…" : changed.length ? `Save ${changed.length === 1 ? "change" : `${changed.length} changes`}` : "Done"}
        </button>
      </div></div>
    </div>
  );
}
