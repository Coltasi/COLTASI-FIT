import { clampKcal, clampP, optG } from "@/lib/food-shared";

/** Meals eaten out: the model guesses each food at a normal portion, everything after that is plain math here. */
export const SIZES = ["Small", "Normal", "Large"] as const;
export type OutSize = (typeof SIZES)[number];
const SCALE: Record<OutSize, number> = { Small: 0.75, Normal: 1, Large: 1.3 };

/** One food as estimated, for a normal portion. */
export type OutFood = { name: string; kcal: number; fat_g: number; carbs_g: number; fiber_g: number | null; protein_g: number };
/** A food on screen. `typed`: calories you entered yourself. `adjust`: that correction, carried over when the size changes. */
export type OutItem = OutFood & { adjust: number; typed: string | null };
export type OutTotals = { kcal: number; fat_g: number; carbs_g: number; fiber_g: number | null; protein_g: number };

/** A meal logged at a place before, offered again with the same numbers. */
export type PastMeal = OutTotals & { id: string; place: string; name: string; at: string };

const r1 = (n: number) => Math.round(n * 10) / 10;
export const toItem = (f: OutFood): OutItem => ({ ...f, adjust: 1, typed: null });

/** The typed calories as a number, or null when they can't be used. */
function typedKcal(i: OutItem): number | null {
  if (i.typed == null || !/^\d{1,4}$/.test(i.typed.trim())) return null;
  const n = Number(i.typed);
  return n <= 5000 ? n : null;
}
export const itemBad = (i: OutItem) => i.typed != null && typedKcal(i) == null;

/** Guesses are rounded to 10 kcal; numbers you typed are kept exactly. */
export function itemKcal(i: OutItem, size: OutSize): number {
  return typedKcal(i) ?? Math.round((i.kcal * i.adjust * SCALE[size]) / 10) * 10;
}

export function outTotals(items: OutItem[], size: OutSize): OutTotals {
  const t = { kcal: 0, fat_g: 0, carbs_g: 0, fiber_g: 0, protein_g: 0 };
  let known = items.length > 0;
  for (const i of items) {
    const typed = typedKcal(i);
    // Changing a food's calories means you had more or less of it, so its macros move with it.
    const f = typed != null && i.kcal > 0 ? typed / i.kcal : i.adjust * SCALE[size];
    t.kcal += itemKcal(i, size);
    t.fat_g += i.fat_g * f; t.carbs_g += i.carbs_g * f; t.protein_g += i.protein_g * f;
    if (i.fiber_g == null) known = false; else t.fiber_g += i.fiber_g * f;
  }
  return { kcal: t.kcal, fat_g: r1(t.fat_g), carbs_g: r1(t.carbs_g), fiber_g: known ? r1(t.fiber_g) : null, protein_g: r1(t.protein_g) };
}

/** Switching size keeps your corrections: a food you raised stays raised, in proportion. */
export function resize(items: OutItem[], from: OutSize): OutItem[] {
  return items.map((i) => {
    const typed = typedKcal(i);
    if (i.typed == null) return i;
    if (typed == null) return { ...i, typed: null };
    if (i.kcal <= 0) return { ...i, kcal: typed / SCALE[from], adjust: 1, typed: null };
    return { ...i, adjust: typed / (i.kcal * SCALE[from]), typed: null };
  });
}

/** Reads the model's reply. Null when it isn't usable. */
export function parseOut(text: string | null): OutFood[] | null {
  const m = text?.match(/\{[\s\S]*\}/);
  if (!m) return null;
  try {
    const list = JSON.parse(m[0])?.foods;
    if (!Array.isArray(list)) return null;
    const foods = list.slice(0, 12).flatMap((f): OutFood[] => {
      const name = String(f?.name ?? "").trim().slice(0, 40);
      const given = Number(f?.kcal);
      if (!name || f?.kcal == null || !Number.isFinite(given)) return [];
      const fat_g = clampP(f.fat_g), carbs_g = clampP(f.carbs_g), protein_g = clampP(f.protein_g);
      // Calories can be higher than the macros (alcohol), but never well below them.
      const macros = 9 * fat_g + 4 * carbs_g + 4 * protein_g;
      return [{ name, kcal: clampKcal(given < macros * 0.85 ? macros : given), fat_g, carbs_g, protein_g, fiber_g: optG(f.fiber_g) }];
    });
    return foods.length ? foods : null;
  } catch { return null; }
}

const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

/** The newest copy of each meal had at each place. */
export function latestMeals(meals: PastMeal[]): PastMeal[] {
  const seen = new Set<string>();
  return [...meals].sort((a, b) => b.at.localeCompare(a.at)).filter((m) => {
    const k = `${plain(m.place)}|${plain(m.name)}`;
    return !seen.has(k) && !!seen.add(k);
  });
}

/** Past meals at places matching what's typed in "Where?", newest first. */
export function mealsAt(meals: PastMeal[], where: string): PastMeal[] {
  const w = plain(where);
  return w.length < 2 ? [] : latestMeals(meals).filter((m) => plain(m.place).includes(w)).slice(0, 5);
}

/** The log entry's name: what you typed, cut at a word if it's long. */
export function mealName(text: string): string {
  const t = text.replace(/\s+/g, " ").trim();
  return t.length <= 80 ? t : `${t.slice(0, 79).replace(/\s+\S*$/, "")}…`;
}
