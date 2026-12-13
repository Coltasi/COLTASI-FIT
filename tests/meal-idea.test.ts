import { describe, expect, it } from "vitest";
import { bestFirst, fitPlate, ideaTotals, isBreakfastHour, overs, usualBreakfasts, type BreakfastFood, type Goal } from "@/lib/meal-idea";

const food = (name: string, kcal: number): BreakfastFood => ({ name, savedId: name, unit: "g", per: { kcal, protein_g: 10, carbs_g: 0, fat_g: 0, base: 100 } });
const foods = ["Skyr Natural Yogurt", "Whey protein powder", "Strawberries", "Blueberries", "Tomato", "Banana"].map((n) => food(n, 100));
const on = (day: string, name: string, kcal: number) => ({ day, name, kcal });

describe("meal idea time of day", () => {
  it("is breakfast until noon", () => {
    expect(isBreakfastHour(11)).toBe(true);
    expect(isBreakfastHour(12)).toBe(false);
  });
  it("builds breakfast only from repeat morning foods at the usual amount", () => {
    const logs = ["d1", "d2"].flatMap((d) => [on(d, "Skyr Natural Yogurt", 150), on(d, "Strawberries", 50), on(d, "Blueberries", 50), on(d, "Tomato", 50)]);
    const [first] = usualBreakfasts(foods, [...logs, on("d1", "Banana", 100)], 40);
    expect(first.map((o) => o[0].name)).toEqual(["Skyr Natural Yogurt", "Strawberries", "Blueberries"]);
    expect(first[0][0].amount).toBe(150);
    expect(first.flat().some((f) => f.name === "Tomato" || f.name === "Banana")).toBe(false);
  });
  it("has nothing to offer without a morning history", () => {
    expect(usualBreakfasts(foods, [], 40)).toEqual([]);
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
