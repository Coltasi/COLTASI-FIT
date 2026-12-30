import { describe, expect, it } from "vitest";
import { burnCheck } from "@/lib/burn-check";
import { addDays } from "@/lib/dates";

const from = "2026-12-03", to = "2026-12-27", today = "2026-12-30";
const days = (kcal: number, n = 24) => Array.from({ length: n }, (_, i) => ({ day: addDays(from, i), kcal }));
const run = (weight: number, fat: number, o: Partial<Parameters<typeof burnCheck>[0]> = {}) => burnCheck({
  today, burn: days(2938), eaten: days(2348), creatineSince: "2026-11-29",
  scans: [{ scanned_on: to, weight_kg: weight, fat_mass_kg: fat }, { scanned_on: "2026-12-18", weight_kg: 97.2, fat_mass_kg: 20.1 }, { scanned_on: from, weight_kg: 97.3, fat_mass_kg: 20.1 }], ...o,
});

describe("burn check", () => {
  it("sees fat going while the scale is flat, and mentions new creatine", () => {
    const c = run(97.3, 18.7)!;
    expect(c).toMatchObject({ state: "fat-down", from, to, creatine: true });
    expect(c.expectedKg).toBeCloseTo(1.84, 1);
    expect(c.fatLostKg).toBeCloseTo(1.4);
    expect(c.weightLostKg).toBeCloseTo(0);
  });
  it("tells a stall from slow loss from agreement", () => {
    expect(run(97.3, 20)!.state).toBe("flat");
    expect(run(98.3, 20.6)!.state).toBe("slow");
    expect(run(95.8, 18.9)).toMatchObject({ state: "agrees", creatine: false });
  });
  it("stops mentioning creatine after six weeks, or when there is none", () => {
    expect(run(97.3, 18.7, { creatineSince: "2026-11-17" })!.creatine).toBe(false);
    expect(run(97.3, 18.7, { creatineSince: null })!.creatine).toBe(false);
  });
  it("says nothing without enough to go on", () => {
    expect(run(97.3, 18.7, { eaten: days(2348, 12) })).toBeNull();
    expect(run(97.3, 18.7, { eaten: days(800) })).toBeNull();
    expect(run(97.3, 18.7, { eaten: days(2900) })).toBeNull();
    expect(run(97.3, 18.7, { today: "2027-01-20" })).toBeNull();
    expect(run(97.3, 18.7, { scans: [{ scanned_on: to, weight_kg: 97, fat_mass_kg: 19 }] })).toBeNull();
    expect(run(93, 17)).toBeNull();
  });
});
