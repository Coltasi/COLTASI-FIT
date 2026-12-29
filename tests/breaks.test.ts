import { describe, expect, it } from "vitest";
import { upcomingBreak, weekAroundBreak, type Break } from "@/lib/breaks";
import type { ProgramDay } from "@/lib/data";

const day = (id: string, program: string, day_order: number) => ({ id, name: id, program, day_order, exercises: [] }) as unknown as ProgramDay;
const A = day("A", "holiday", 1), B = day("B", "holiday", 2);
const rotation = ["Pull", "Legs", "Upper", "Lower", "Push"].map((n, i) => day(n, "split", i + 1));
const brk: Break = { id: "x", name: null, start_date: "2026-12-28", end_date: "2027-01-06", workouts_per_week: 3, kettlebells_kg: [20] };

const plan = (today: string, o: { done?: number; breakDone?: number; doneToday?: boolean; next?: ProgramDay } = {}) =>
  weekAroundBreak(brk, {
    today, program: [A, B, ...rotation], rotation, nextHoliday: o.next ?? A, cap: 5,
    done: o.done ?? 0, breakDone: o.breakDone ?? 0, doneToday: !!o.doneToday,
  }).map((d) => d.id);

describe("week around a break", () => {
  it("drops the Split days a break covers", () => expect(plan("2026-12-27", { done: 1, doneToday: true })).toEqual(["A", "B", "A"]));
  it("keeps today's Split day before the break", () => expect(plan("2026-12-27")).toEqual(["Pull", "A", "B", "A"]));
  it("starts from the holiday workout due next", () => expect(plan("2026-12-28", { next: B })).toEqual(["B", "A", "B"]));
  it("counts down as holiday workouts get done", () => expect(plan("2026-12-29", { done: 2, breakDone: 1, doneToday: true, next: B })).toEqual(["B", "A"]));
  it("goes back to the Split after the break", () => expect(plan("2027-01-03")).toEqual(["A", "B", "A", "Pull", "Legs"]));
  it("only warns in the last 3 days", () => {
    expect(upcomingBreak([brk], "2026-12-24")).toBeNull();
    expect(upcomingBreak([brk], "2026-12-25")).toBe(brk);
    expect(upcomingBreak([brk], "2026-12-28")).toBeNull();
  });
});
