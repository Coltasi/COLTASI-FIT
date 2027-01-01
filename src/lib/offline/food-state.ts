import { DRINKS, drinkName } from "@/lib/drinks";
import type { Ingredient } from "@/lib/dish";
import type { Label } from "@/lib/portion";
import { latestMeals, type PastMeal } from "@/lib/eating-out";
import type { FoodEntry, FoodOp } from "./types";

export type SavedFood = { id: string; name: string; label: Label; lastAmount: number | null;
  /** What went into it, for a dish built in the app. */
  recipe?: Ingredient[] | null };
/** The food screens' data as kept on the phone: saved foods, recent days and targets. */
export type FoodKit = {
  /** First day whose entries are all here. */
  from: string;
  saved: SavedFood[];
  entries: (FoodEntry & { savedId: string | null })[];
  /** Meals eaten out at a named place, to log again. Missing on copies saved by older versions. */
  outs?: PastMeal[];
  targets: { kcal: number | null; protein: number | null; carbs: number | null; fat: number | null };
};

export const drinkEntry = (op: Extract<FoodOp, { a: "foodDrink" }>): FoodEntry => {
  const d = DRINKS[op.kind];
  return {
    id: op.id, day: op.day, name: drinkName(op.kind, op.count), kcal: d.kcal * op.count, protein_g: 0, carbs_g: Math.min(500, d.carbs * op.count), fat_g: 0, fiber_g: 0,
    portion: `${op.count} × ${d.label.toLowerCase()}`.slice(0, 24), source: "drink", at: op.at,
  };
};

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The phone's version of each food change. Applying one twice changes nothing the second time. */
export function applyFoodOp(kit: FoodKit, op: FoodOp): FoodKit {
  const add = (e: FoodEntry, savedId: string | null) => [...kit.entries.filter((x) => x.id !== e.id), { ...e, savedId }];
  if (op.a === "foodDrink") return { ...kit, entries: add(drinkEntry(op), null) };
  if (op.a === "savedDelete") return { ...kit, saved: kit.saved.filter((s) => s.id !== op.savedId) };
  if (op.a === "savedPut") {
    const old = kit.saved.find((s) => same(s.name, op.name));
    const row: SavedFood = { id: old?.id ?? op.id, name: op.name, label: op.label, lastAmount: op.amount, recipe: old?.recipe ?? null };
    return { ...kit, saved: [row, ...kit.saved.filter((s) => s.id !== row.id)] };
  }
  if (op.a === "foodEdit") {
    const by = new Map(op.edits.map((e) => [e.id, e]));
    const outs = kit.outs?.flatMap((m) => {
      const e = by.get(m.id);
      if (!e) return [m];
      return e.remove ? [] : [{ ...m, name: e.name, kcal: e.kcal, protein_g: e.protein_g, carbs_g: e.carbs_g ?? 0, fat_g: e.fat_g ?? 0, fiber_g: e.fiber_g === undefined ? m.fiber_g : e.fiber_g }];
    });
    return {
      ...kit, ...(outs ? { outs } : {}),
      entries: kit.entries.flatMap((x) => {
        const e = by.get(x.id);
        if (!e) return [x];
        if (e.remove) return [];
        return [{ ...x, name: e.name, kcal: e.kcal, protein_g: e.protein_g, carbs_g: e.carbs_g, fat_g: e.fat_g, day: e.day, ...(e.fiber_g !== undefined ? { fiber_g: e.fiber_g } : {}), ...(e.portion !== undefined ? { portion: e.portion } : {}) }];
      }),
    };
  }
  let saved = kit.saved;
  let savedId = op.savedId;
  if (op.save) {
    const old = saved.find((s) => same(s.name, op.entry.name));
    const row: SavedFood = { id: old?.id ?? op.save.id, name: op.entry.name, label: op.save.label, lastAmount: op.save.amount, recipe: op.save.recipe ?? old?.recipe ?? null };
    saved = [row, ...saved.filter((s) => s.id !== row.id)];
    savedId = row.id;
  } else if (savedId) {
    const hit = saved.find((s) => s.id === savedId);
    if (hit) saved = [{ ...hit, lastAmount: op.amount ?? hit.lastAmount }, ...saved.filter((s) => s.id !== savedId)];
  }
  const e = op.entry;
  const outs = e.source === "out" && e.place
    ? latestMeals([{ id: e.id, place: e.place, name: e.name, at: e.at, kcal: e.kcal, protein_g: e.protein_g, carbs_g: e.carbs_g ?? 0, fat_g: e.fat_g ?? 0, fiber_g: e.fiber_g ?? null }, ...(kit.outs ?? []).filter((m) => m.id !== e.id)])
    : kit.outs;
  return { ...kit, saved, ...(outs ? { outs } : {}), entries: add(e, savedId) };
}
