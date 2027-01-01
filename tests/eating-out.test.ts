// Fiber next to the macros, and meals eaten out logged as estimates.
import { describe, expect, it } from "vitest";
import { itemBad, itemKcal, latestMeals, mealName, mealsAt, outTotals, parseOut, resize, toItem, type PastMeal } from "@/lib/eating-out";
import { applyFoodOp, type FoodKit } from "@/lib/offline/food-state";
import { todayLine } from "@/lib/food-coach";
import { fiberTarget } from "@/lib/food-shared";
import { scale } from "@/lib/portion";

const chicken = { name: "Chicken", kcal: 400, fat_g: 20, carbs_g: 0, fiber_g: 0, protein_g: 52 };
const potatoes = { name: "Potatoes", kcal: 300, fat_g: 10, carbs_g: 46, fiber_g: 4, protein_g: 5 };
const items = [chicken, potatoes].map(toItem);

describe("eating out", () => {
  it("adds up the foods and scales with the size", () => {
    expect(outTotals(items, "Normal")).toEqual({ kcal: 700, fat_g: 30, carbs_g: 46, fiber_g: 4, protein_g: 57 });
    expect(outTotals(items, "Large").kcal).toBe(910);
    expect(outTotals(items, "Small").kcal).toBe(530); // 300 + 225 rounded to 230
  });
  it("keeps typed calories exactly, and moves that food's macros with them", () => {
    const t = outTotals([{ ...items[0], typed: "613" }, items[1]], "Normal");
    expect(t.kcal).toBe(913);
    expect(t.protein_g).toBeCloseTo(52 * (613 / 400) + 5, 1);
  });
  it("carries a correction over when the size changes", () => {
    const next = resize([{ ...items[0], typed: "600" }], "Normal");
    expect(itemKcal(next[0], "Normal")).toBe(600);
    expect(itemKcal(next[0], "Large")).toBe(780);
    expect(itemKcal(resize([{ ...items[0], kcal: 0, typed: "90" }], "Normal")[0], "Normal")).toBe(90);
  });
  it("won't accept unusable calories", () => {
    for (const typed of ["", "abc", "-5", "9000"]) expect(itemBad({ ...items[0], typed })).toBe(true);
    expect(itemBad({ ...items[0], typed: "0" })).toBe(false);
  });
  it("says fiber is unknown rather than zero", () => {
    expect(outTotals([items[0], { ...items[1], fiber_g: null }], "Normal").fiber_g).toBeNull();
  });
  it("reads the model's reply and repairs calories below their macros", () => {
    expect(parseOut('Sure: {"foods":[{"name":"Chips","kcal":100,"fat_g":20,"carbs_g":40,"fiber_g":4,"protein_g":4},{"name":"Wine","kcal":120,"fat_g":0,"carbs_g":4,"fiber_g":0,"protein_g":0},{"kcal":5}]}')
      ?.map((f) => [f.name, f.kcal])).toEqual([["Chips", 356], ["Wine", 120]]);
    for (const bad of [null, "no", '{"foods":[]}', '{"foods":[{"name":"X"}]}', "{oops}"]) expect(parseOut(bad)).toBeNull();
  });
  it("cuts a long description at a word", () => {
    const n = mealName("roast chicken ".repeat(10));
    expect(n.length).toBeLessThanOrEqual(80);
    expect(n.endsWith("…")).toBe(true);
  });
});

const past = (id: string, place: string, name: string, kcal: number, at: string): PastMeal => ({ id, place, name, kcal, at, fat_g: 1, carbs_g: 1, fiber_g: 1, protein_g: 1 });

describe("past meals by place", () => {
  const meals = [past("1", "Can Pépe", "Chicken", 900, "2027-01-01"), past("2", "can pepe", "chicken", 1100, "2027-01-05"), past("3", "Noe", "Menu", 1500, "2027-01-03")];
  it("offers the newest version, ignoring accents and capitals", () => {
    expect(mealsAt(meals, "CAN P").map((m) => m.kcal)).toEqual([1100]);
    expect(mealsAt(meals, "")).toEqual([]);
    expect(latestMeals(meals)).toHaveLength(2);
  });
  const kit: FoodKit = { from: "2026-12-20", saved: [], entries: [], targets: { kcal: 2500, protein: 180, carbs: 287, fat: 70 } };
  const entry = { id: "a", day: "2027-01-01", name: "Chicken", kcal: 1100, protein_g: 64, carbs_g: 77, fat_g: 58, fiber_g: 8, portion: null, source: "out" as const, place: "Can Pepe", at: "2027-01-01T21:00:00Z" };
  it("remembers a logged meal on the phone, and a later correction to it", () => {
    let k = applyFoodOp(kit, { a: "food", entry, savedId: null, amount: null, save: null });
    k = applyFoodOp(k, { a: "food", entry, savedId: null, amount: null, save: null });
    expect(k.outs).toHaveLength(1);
    k = applyFoodOp(k, { a: "foodEdit", edits: [{ ...entry, kcal: 1300 }] });
    expect(mealsAt(k.outs!, "pepe")[0].kcal).toBe(1300);
    expect(applyFoodOp(k, { a: "foodEdit", edits: [{ ...entry, remove: true }] }).outs).toEqual([]);
  });
  it("leaves fiber alone when an older app edits an entry", () => {
    const k = applyFoodOp({ ...kit, entries: [{ ...entry, savedId: null }] }, { a: "foodEdit", edits: [{ id: "a", day: entry.day, name: "X", kcal: 1, protein_g: 1, carbs_g: 1, fat_g: 1 }] });
    expect(k.entries[0].fiber_g).toBe(8);
  });
});

describe("fiber", () => {
  it("is 35 g at 2,500 kcal and scales with the portion", () => {
    expect(fiberTarget(2500)).toBe(35);
    expect(fiberTarget(null)).toBeNull();
    const label = { kcal: 100, protein_g: 1, carbs_g: 1, fat_g: 1, baseG: 100, packG: null };
    expect(scale({ ...label, fiber_g: 6 }, 50).fiber_g).toBe(3);
    expect(scale(label, 50).fiber_g).toBeNull();
  });
});

describe("Coach on a day with an estimate", () => {
  const day = { hour: 21, trained: false, kcal: 2700, targetKcal: 2500, protein: 180, targetProtein: 180 };
  it("doesn't call the day over because of one guessed meal", () => {
    expect(todayLine({ ...day, guessed: 1100 })).toContain("rough");
    expect(todayLine(day)).toContain("200 over");
    expect(todayLine({ ...day, kcal: 3200, guessed: 1100 })).toContain("700 over");
  });
});
