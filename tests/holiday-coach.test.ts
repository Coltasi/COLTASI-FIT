import { describe, expect, it } from "vitest";
import { isHolidayWorkout, type Break } from "@/lib/breaks";
import { ruleRead, type Signals } from "@/lib/coach";
import { liftSignal, sleepSignal } from "@/lib/coach-signals";
import { HOLIDAY_VERDICT, effortCallout } from "@/lib/effort";
import { muscleCheck } from "@/lib/food-coach";
import { gymSessions } from "@/lib/lifts";

const brk: Break = { id: "b", name: null, start_date: "2026-12-28", end_date: "2027-01-06", workouts_per_week: 3, kettlebells_kg: [12] };
const stalled = liftSignal({ name: "Seated Row", modality: "cable", repRange: "8–10", history: [80, 80, 80, 80].map((kg, i) => ({ date: `2026-12-0${i + 1}`, sets: [{ weight_kg: kg, reps: 8 - i }] })) }, [], false)!;
const signals = (over: Partial<Signals>): Signals => ({
  kind: "session", today: "2026-12-30", sessionTitle: "Holiday A", liftsFor: "Holiday A", lifts: [], splitDue: [],
  sleep: sleepSignal([], "2026-12-30"), weight: null, holiday: true, holidayWorkout: true, ...over,
});

describe("Coach on holiday", () => {
  it("only treats kettlebell sessions inside a break as holiday workouts", () => {
    expect(isHolidayWorkout("kettlebell", "2026-12-30", [brk])).toBe(true);
    expect(isHolidayWorkout("split", "2026-12-30", [brk])).toBe(false);
    expect(isHolidayWorkout("kettlebell", "2027-01-07", [brk])).toBe(false);
  });
  it("praises showing up and doesn't push", () => {
    const r = ruleRead(signals({}));
    expect(r.headline).toContain("Holiday workout done");
    expect(`${r.headline} ${r.recovery}`).not.toMatch(/lighter|stuck|push|heavier|one more rep/i);
    expect(r.next_session).toContain("No need to go to failure");
  });
  it("leaves gym lifts out of a weigh-in read until the break is over", () => {
    expect(stalled.call).toBe("back_off");
    const weighIn = { kind: "weigh_in" as const, holidayWorkout: false, lifts: [stalled], liftsFor: "Pull" };
    expect(JSON.stringify(ruleRead(signals(weighIn)))).not.toContain("Seated Row");
    expect(ruleRead(signals({ ...weighIn, holiday: false })).next_session).toContain("Seated Row");
  });
  it("never grades a holiday workout as slacking", () => {
    expect(HOLIDAY_VERDICT.grade).toBe("solid");
    expect(effortCallout("okay", HOLIDAY_VERDICT)).toBeNull();
    expect(effortCallout("slacked", HOLIDAY_VERDICT)).toContain("credit");
  });
  it("doesn't tell you to eat more because of a light bell", () => {
    const fullDays = Array.from({ length: 7 }, (_, i) => ({ day: `2026-12-2${i}`, kcal: 2314, protein: 180 }));
    const week = { fullDays, rateKgWeek: -0.3, currentKg: 97, burn: 2901, targetKcal: 2500, targetProtein: 180 };
    expect(muscleCheck({ ...week, lifts: null })).toMatchObject({ ok: true, advice: null });
    expect(muscleCheck({ ...week, lifts: "slipping" })?.ok).toBe(false);
  });
  it("judges progress on gym sessions, unless there are only holiday ones", () => {
    const s = (top: number, holiday: boolean) => ({ date: "2026-12-30", top, sets: [], holiday });
    expect(gymSessions([s(24, false), s(12, true)]).map((x) => x.top)).toEqual([24]);
    expect(gymSessions([s(12, true)]).map((x) => x.top)).toEqual([12]);
  });
});
