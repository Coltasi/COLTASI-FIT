import { addDays, weekStartOf } from "@/lib/dates";
import { kcalOnTarget, proteinHit } from "@/lib/rules";
import type { Num } from "@/lib/rows";

export type MacroKey = "fat" | "carbs" | "protein";
export type TrendKey = "kcal" | MacroKey;
export type MacroRow = { day: string; kcal: Num; protein_g: Num; carbs_g: Num | null; fat_g: Num | null };
/** One day's food. Fat and carbs are null when nothing logged that day carried them. */
export type MacroDay = { day: string; kcal: number; fat: number | null; carbs: number | null; protein: number };
/** One bar: a day, or the average of the full days in a week or month. `days` is how many full days are behind it. */
export type TrendBar = { key: string; days: number; kcal: number | null; fat: number | null; carbs: number | null; protein: number | null; stack: Stack | null };
/** Calories supplied by each macro, plus what the logged macros don't explain. Always adds up to the calories logged. */
export type Stack = { fat: number; carbs: number; protein: number; other: number };
export type Step = "day" | "week" | "month";

export function macroDays(rows: MacroRow[]): MacroDay[] {
  const m = new Map<string, MacroDay>();
  for (const r of rows) {
    const t = m.get(r.day) ?? { day: r.day, kcal: 0, fat: null, carbs: null, protein: 0 };
    t.kcal += Number(r.kcal);
    t.protein += Number(r.protein_g);
    if (r.fat_g != null) t.fat = (t.fat ?? 0) + Number(r.fat_g);
    if (r.carbs_g != null) t.carbs = (t.carbs ?? 0) + Number(r.carbs_g);
    m.set(r.day, t);
  }
  return [...m.values()].sort((a, b) => (a.day < b.day ? -1 : 1));
}

export function mean(xs: (number | null)[]): number | null {
  const v = xs.filter((x): x is number => x != null);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}

/** 9 kcal per gram of fat, 4 per gram of carbs or protein. Scaled down if labels add up to more than the calories logged. */
export function stackOf(d: MacroDay): Stack {
  const fat = (d.fat ?? 0) * 9, carbs = (d.carbs ?? 0) * 4, protein = d.protein * 4;
  const sum = fat + carbs + protein;
  const k = sum > d.kcal ? d.kcal / sum : 1;
  return { fat: fat * k, carbs: carbs * k, protein: protein * k, other: Math.max(0, d.kcal - sum) };
}

/** Bars from `from` to `to`, one per day, Sunday-start week or month. `days` must already be full days only. */
export function trendBars(days: MacroDay[], from: string, to: string, step: Step): TrendBar[] {
  const byDay = new Map(days.map((d) => [d.day, d]));
  const groups = new Map<string, MacroDay[]>();
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const key = step === "day" ? d : step === "week" ? weekStartOf(d) : `${d.slice(0, 7)}-01`;
    if (!groups.has(key)) groups.set(key, []);
    const hit = byDay.get(d);
    if (hit) groups.get(key)!.push(hit);
  }
  return [...groups].map(([key, g]) => {
    const stacks = g.map(stackOf);
    const avg = (f: (s: Stack) => number) => mean(stacks.map(f)) ?? 0;
    return {
      key, days: g.length,
      kcal: mean(g.map((d) => d.kcal)), fat: mean(g.map((d) => d.fat)), carbs: mean(g.map((d) => d.carbs)), protein: mean(g.map((d) => d.protein)),
      stack: g.length ? { fat: avg((s) => s.fat), carbs: avg((s) => s.carbs), protein: avg((s) => s.protein), other: avg((s) => s.other) } : null,
    };
  });
}

/** Protein is a floor, calories a range (see lib/rules), fat a ceiling with 5% slack. Carbs aren't scored: under isn't a win or a miss. */
export function onTarget(k: TrendKey, value: number | null, target: number | null): boolean | null {
  if (value == null || !target || k === "carbs") return null;
  if (k === "protein") return proteinHit(value, target);
  return k === "kcal" ? kcalOnTarget(value, target) : value <= target * 1.05;
}
