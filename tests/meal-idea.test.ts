import { describe, expect, it } from "vitest";
import { isBreakfastHour, usualBreakfasts, type BreakfastFood } from "@/lib/meal-idea";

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
