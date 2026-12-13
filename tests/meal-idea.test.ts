import { describe, expect, it } from "vitest";
import { fitsBreakfast, isBreakfastHour } from "@/lib/meal-idea";

describe("meal idea time of day", () => {
  it("is breakfast until noon", () => {
    expect(isBreakfastHour(8)).toBe(true);
    expect(isBreakfastHour(11)).toBe(true);
    expect(isBreakfastHour(12)).toBe(false);
    expect(isBreakfastHour(20)).toBe(false);
  });
  it("keeps lunch and dinner foods out of breakfast", () => {
    for (const n of ["Cod fillet", "Basmati rice", "Lean beef mince", "Chicken breast"]) expect(fitsBreakfast(n)).toBe(false);
    for (const n of ["Greek yogurt", "Eggs", "Rice cakes", "Oats", "Turkey slices", "Smoked salmon"]) expect(fitsBreakfast(n)).toBe(true);
  });
});
