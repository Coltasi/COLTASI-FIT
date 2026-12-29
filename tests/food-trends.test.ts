import { describe, expect, it } from "vitest";
import { macroDays, onTarget, stackOf, trendBars, type MacroDay } from "@/lib/food-trends";

const day = (d: string, o: Partial<MacroDay> = {}): MacroDay => ({ day: d, kcal: 2000, fat: 60, carbs: 200, protein: 150, ...o });

describe("food trends", () => {
  it("adds up a day and keeps fat and carbs unknown when nothing carried them", () => {
    const [a, b] = macroDays([
      { day: "2026-12-02", kcal: 300, protein_g: "20.5", carbs_g: null, fat_g: null },
      { day: "2026-12-01", kcal: 500, protein_g: "10", carbs_g: "40", fat_g: 0 },
      { day: "2026-12-01", kcal: 100, protein_g: 5, carbs_g: null, fat_g: null },
    ]);
    expect(a).toEqual({ day: "2026-12-01", kcal: 600, fat: 0, carbs: 40, protein: 15 });
    expect(b).toEqual({ day: "2026-12-02", kcal: 300, fat: null, carbs: null, protein: 20.5 });
  });
  it("always stacks to the calories logged", () => {
    for (const d of [day("x"), day("x", { fat: null, carbs: null }), day("x", { fat: 200 }), day("x", { kcal: 0, fat: 0, carbs: 0, protein: 0 })]) {
      const s = stackOf(d);
      expect(s.fat + s.carbs + s.protein + s.other).toBeCloseTo(d.kcal);
    }
  });
  it("makes one bar per day, with gaps for days not logged", () => {
    const bars = trendBars([day("2026-12-01"), day("2026-12-03")], "2026-12-01", "2026-12-03", "day");
    expect(bars.map((b) => b.kcal)).toEqual([2000, null, 2000]);
  });
  it("averages full days into Sunday weeks and months across a year end", () => {
    const days = [day("2026-12-26", { kcal: 1000 }), day("2026-12-27", { kcal: 2000, fat: null }), day("2027-01-02", { kcal: 3000, fat: 80 })];
    const weeks = trendBars(days, "2026-12-20", "2027-01-02", "week");
    expect(weeks.map((b) => [b.key, b.kcal, b.fat, b.days])).toEqual([["2026-12-20", 1000, 60, 1], ["2026-12-27", 2500, 80, 2]]);
    expect(trendBars(days, "2026-12-01", "2027-01-02", "month").map((b) => b.key)).toEqual(["2026-12-01", "2027-01-01"]);
  });
  it("has no bars when the range hasn't started (January 1st, year to date)", () => {
    expect(trendBars([], "2027-01-01", "2026-12-31", "month")).toEqual([]);
  });
  it("scores protein as a floor, calories and fat as ceilings, carbs not at all", () => {
    expect([onTarget("protein", 171, 180), onTarget("protein", 170, 180)]).toEqual([true, false]);
    expect([onTarget("fat", 73, 70), onTarget("fat", 74, 70), onTarget("kcal", 2626, 2500)]).toEqual([true, false, false]);
    expect([onTarget("carbs", 100, 287), onTarget("fat", null, 70), onTarget("kcal", 2000, null)]).toEqual([null, null, null]);
  });
});
