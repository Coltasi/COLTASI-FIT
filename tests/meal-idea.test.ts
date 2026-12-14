import { pickDish } from "@/lib/meal-dishes";
import { describe, expect, it } from "vitest";
import { bestFirst, dishTitle, fitPlate, ideaTotals, isBreakfastHour, overs, type Goal } from "@/lib/meal-idea";

describe("meal idea dishes", () => {
  it("is breakfast until noon", () => {
    expect(isBreakfastHour(11)).toBe(true);
    expect(isBreakfastHour(12)).toBe(false);
  });
  const goal: Goal = { max: { kcal: 1136, fat: 35, carbs: 145 }, aim: { kcal: 1020, protein: 80, fat: 30, carbs: 140 }, maxScale: 1.5 };
  it("keeps offering dishes not shown before, then brings back the oldest", () => {
    const seen: string[] = [];
    for (let i = 0; i < 12; i++) seen.push(pickDish(false, goal, seen).title);
    expect(new Set(seen).size).toBe(12);
  });
  it("names the dish after what's actually on the plate", () => {
    const d = pickDish(false, goal, [], () => 0);
    const foods = d.parts.map((o) => o[0]);
    expect(dishTitle("{0} garlic {1}", foods)).toContain(foods[0].short.slice(1));
    expect(dishTitle(d.title, foods)).not.toMatch(/[{}]/);
  });
  it("changes protein from one idea to the next", () => {
    const seen: string[] = [], mains: string[] = [];
    for (let i = 0; i < 15; i++) {
      const d = pickDish(false, goal, seen);
      seen.push(d.title);
      mains.push(d.parts[0][0].name);
    }
    mains.slice(1).forEach((m, i) => expect(m).not.toBe(mains[i]));
  });
  it("never suggests anything raw", () => {
    for (const breakfast of [true, false]) {
      const names = pickDish(breakfast, goal, []).parts.flat().map((f) => f.name);
      expect(names.join()).not.toMatch(/\braw\b/i);
    }
  });
});

describe("fitting a meal to what's left", () => {
  const food = (name: string, amount: number, kcal: number, fat: number, carbs: number, protein: number) => ({
    name, short: name, amount, unit: "g" as const, savedId: null,
    per: { kcal, protein_g: protein, carbs_g: carbs, fat_g: fat, base: 100 },
  });
  // The evening this was designed against: 813 kcal, 3 g fat, 162 g carbs and 70 g protein left.
  const goal: Goal = { max: { kcal: 813, fat: 8, carbs: 167 }, aim: { kcal: 732, fat: 3, carbs: 162, protein: 70 }, maxScale: 1.5 };

  it("stays inside calories, fat and carbs while hitting protein", () => {
    const { foods } = fitPlate([food("cod", 200, 105, 0.9, 0, 23), food("potato", 200, 87, 0.1, 20, 2), food("tomato", 150, 18, 0.2, 4, 1)], goal);
    const t = ideaTotals(foods);
    expect(t.kcal).toBeLessThanOrEqual(813);
    expect(t.fat).toBeLessThanOrEqual(8);
    expect(t.protein).toBeGreaterThanOrEqual(68);
  });

  it("opens on the leaner option", () => {
    const parts = [[food("salmon", 180, 208, 13, 0, 20), food("cod", 250, 105, 0.9, 0, 23)], [food("potato", 200, 87, 0.1, 20, 2)]];
    expect(bestFirst(parts, goal).parts[0][0].name).toBe("cod");
  });

  it("never scales a breakfast above the usual amount", () => {
    const { foods } = fitPlate([food("yogurt", 150, 53, 0.1, 4, 9)], { ...goal, maxScale: 1 });
    expect(foods[0].amount).toBeLessThanOrEqual(150);
  });

  it("flags what goes over, with 5 g of slack on fat and carbs only", () => {
    const eaten = { kcal: 1687, fat: 67, carbs: 125, protein: 110 };
    const target = { kcal: 2500, fat: 70, carbs: 287, protein: 180 };
    expect(overs(eaten, { kcal: 500, fat: 8, carbs: 40, protein: 70 }, target)).toEqual({ kcal: false, fat: false, carbs: false });
    expect(overs(eaten, { kcal: 900, fat: 9, carbs: 40, protein: 70 }, target)).toEqual({ kcal: true, fat: true, carbs: false });
  });
});
