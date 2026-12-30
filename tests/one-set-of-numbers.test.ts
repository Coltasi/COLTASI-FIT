import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { onPace, trendRate } from "@/lib/coach";
import { todayLine } from "@/lib/food-coach";
import { onTarget } from "@/lib/food-trends";
import { pepTalk } from "@/lib/pep";
import { kcalOnTarget, proteinHit } from "@/lib/rules";
import { scoreWeek } from "@/lib/score";

const kcalPoints = (kcal: number, protein = 180) => {
  const week = Array.from({ length: 7 }, (_, i) => `2026-12-${20 + i}`);
  const s = scoreWeek({ sessions: week, hardSets: [], sleep: [], steps: [], sickDays: [], breaks: [], kcalTarget: 2500, proteinTarget: 180,
    food: week.map((day) => ({ day, kcal, protein })) }, week[0]);
  return Object.fromEntries(s.parts.map((p) => [p.label, p.points === p.max]));
};

describe("every screen gives a day the same verdict", () => {
  it("calories: score, trends and the shared rule agree", () => {
    for (const kcal of [1669, 2199, 2200, 2500, 2600, 2601, 3549]) {
      const ok = kcalOnTarget(kcal, 2500);
      expect([kcal, onTarget("kcal", kcal, 2500), kcalPoints(kcal).Calories]).toEqual([kcal, ok, ok]);
    }
  });
  it("protein: 171 g of 180 is a hit on Food, on Today and in trends", () => {
    expect([proteinHit(171, 180), onTarget("protein", 171, 180), proteinHit(170, 180)]).toEqual([true, true, false]);
    const line = todayLine({ hour: 21, trained: false, kcal: 2450, targetKcal: 2500, protein: 172, targetProtein: 180 });
    expect(line).toBe("Calories on target. Clean day.");
  });
  it("yesterday only gets 'on target' praise when the score would agree", () => {
    const talk = (kcal: number) => pepTalk({ today: "2026-12-22", units: "metric", inProgressTitle: null, doneTodayTitle: null, nextDayName: "Pull", workoutsThisWeek: 1,
      daysSinceWorkout: 1, roughNight: false, yesterday: { kcal, protein: 184, logged: true }, targets: { kcal: 2500, protein: 180 }, dryDays: null, bodyFat: { now: null, goal: null }, weight: { now: null, goal: null } })[0];
    expect(talk(1669)).not.toMatch(/on target/);
    expect(talk(2450)).toMatch(/on target/);
  });
});

describe("one weight trend", () => {
  const p = (measured_on: string, weight_kg: number) => ({ measured_on, weight_kg });
  const scans = [p("2026-11-23", 98.6), p("2026-11-30", 97.8), p("2026-12-08", 96.8), p("2026-12-27", 97.3)];
  it("counts a scan and a weigh-in on the same day once", () => {
    expect(trendRate([...scans, scans[0], scans[1]], "2026-12-30")).toBeCloseTo(trendRate(scans, "2026-12-30")!);
  });
  it("reads fat loss at pace as on pace", () => {
    const fat = [p("2026-11-23", 21.3), p("2026-11-30", 20.9), p("2026-12-08", 19.3), p("2026-12-27", 18.7)];
    expect(onPace(trendRate(fat, "2026-12-30"), -0.5)).toBe(true);
  });
});
