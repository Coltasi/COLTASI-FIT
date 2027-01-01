import type { Label, Macros } from "@/lib/portion";
import { clampKcal, clampP, okAmount, okG, optG } from "@/lib/food-shared";

/** One food in a dish, with its label as it was when the dish was saved. `amount` is g/ml, or packs when the label is per pack. */
export type Ingredient = { name: string; label: Label; amount: number; savedId: string | null };
export type DishMode = "all" | "half" | "weigh";

/** Everything that went in, unrounded. Fat, carbs or fiber are unknown if any food's are unknown. */
export function dishTotal(items: { label: Label; amount: number }[]): Macros {
  const sum = (pick: (l: Label) => number | null | undefined) => items.reduce<number | null>((t, { label, amount }) => {
    const v = pick(label);
    return t == null || v == null ? null : t + v * (label.baseG ? amount / label.baseG : amount);
  }, 0);
  return { kcal: sum((l) => l.kcal) ?? 0, protein_g: sum((l) => l.protein_g) ?? 0, carbs_g: sum((l) => l.carbs_g), fat_g: sum((l) => l.fat_g), fiber_g: sum((l) => l.fiber_g) };
}

export const times = (m: Macros, f: number): Macros => ({ kcal: m.kcal * f, protein_g: m.protein_g * f, carbs_g: m.carbs_g == null ? null : m.carbs_g * f, fat_g: m.fat_g == null ? null : m.fat_g * f, fiber_g: m.fiber_g == null ? null : m.fiber_g * f });

const r1 = (n: number) => Math.round(n * 10) / 10;
export const rounded = (m: Macros): Macros => ({ kcal: Math.round(m.kcal), protein_g: r1(m.protein_g), carbs_g: m.carbs_g == null ? null : r1(m.carbs_g), fat_g: m.fat_g == null ? null : r1(m.fat_g), fiber_g: m.fiber_g == null ? null : r1(m.fiber_g) });

/** The finished dish as a saved food: per 100 g when it was weighed once cooked, otherwise one whole dish. */
export function dishLabel(total: Macros, whole: number | null): Label {
  return whole ? { ...rounded(times(total, 100 / whole)), baseG: 100, packG: whole, unit: "g" } : { ...rounded(total), baseG: null, packG: null, unit: "g" };
}

/** A recipe from the phone or the database, with anything unusable dropped. Null when nothing is left. */
export function cleanRecipe(v: unknown): Ingredient[] | null {
  if (!Array.isArray(v)) return null;
  const out = v.slice(0, 40).flatMap((x): Ingredient[] => {
    const name = String(x?.name ?? "").trim().slice(0, 80), amount = okAmount(Number(x?.amount)), l = x?.label;
    if (!name || !amount || !l || !Number.isFinite(Number(l.kcal))) return [];
    return [{
      name, amount, savedId: typeof x.savedId === "string" ? x.savedId.slice(0, 36) : null,
      label: { kcal: clampKcal(l.kcal), protein_g: clampP(l.protein_g), carbs_g: optG(l.carbs_g), fat_g: optG(l.fat_g), ...(l.fiber_g === undefined ? {} : { fiber_g: optG(l.fiber_g) }), baseG: okG(l.baseG), packG: okG(l.packG), unit: l.unit === "ml" ? "ml" : "g" },
    }];
  });
  return out.length ? out : null;
}
