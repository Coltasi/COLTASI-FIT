import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { judge, focusOf, type BodyScan } from "@/lib/on-track";
import { weightAtGoal } from "@/lib/on-track-weight";
import { habitRows, scoreWeek, type ScoreInput } from "@/lib/score";

const T = "2026-12-30";
const scan = (day: string, kg: number, fatPct: number, fatKg: number, muscleKg: number): BodyScan => ({ day, kg, fatPct, fatKg, muscleKg });
const real = [scan("2026-11-23", 98.6, 21.6, 21.3, 73.5), scan("2026-11-30", 97.8, 21.4, 20.9, 73.1), scan("2026-12-08", 96.8, 19.9, 19.3, 73.7), scan("2026-12-18", 97.2, 20.7, 20.1, 73.3), scan("2026-12-27", 97.3, 19.2, 18.7, 74.7)];

describe("am I on track", () => {
  it("says yes when fat falls at pace and muscle holds, even with a flat scale", () => expect(judge(real, 15, -0.5, T).state).toBe("yes"));
  it("isn't flipped by one odd scan", () => expect(judge([...real.slice(0, 4), scan("2026-12-27", 97.3, 20, 19.4, 73.5)], 15, -0.4, T).good).toBe(true));
  it("says not yet when fat is flat, slow, or muscle goes with it", () => {
    expect(judge(real.map((s) => ({ ...s, fatKg: 21 })), 15, -0.5, T).state).toBe("flat");
    expect(judge(real.map((s, i) => ({ ...s, fatKg: 21 - i * 0.2 })), 15, -0.5, T).state).toBe("slow");
    expect(judge(real.map((s, i) => ({ ...s, muscleKg: 75 - i })), 15, -0.5, T).state).toBe("muscle");
  });
  it("won't guess from too few or too old scans", () => {
    expect(judge(real.slice(0, 2), 15, -0.5, T).good).toBeNull();
    expect(judge(real, 15, -0.5, "2027-01-20").good).toBeNull();
  });
  it("celebrates the goal, and works out weight from lean mass", () => {
    expect(judge([...real, scan("2026-12-30", 92, 14.9, 13.7, 75)], 15, -0.5, T).state).toBe("reached");
    expect(weightAtGoal({ kg: 97.3, fatPct: 19.2 }, 15)).toBe(92.5);
  });
});

const week = Array.from({ length: 7 }, (_, i) => `2026-12-${23 + i}`);
const input = (o: Partial<ScoreInput> = {}): ScoreInput => ({
  sessions: week.slice(0, 4), hardSets: [], sleep: week.map((day) => ({ day, hours: 7.5 })), food: week.map((day) => ({ day, kcal: 2400, protein: 180 })),
  steps: week.map((day) => ({ day, steps: 11000 })), sickDays: [], breaks: [], kcalTarget: 2500, proteinTarget: 180, ...o });

describe("the week's habits", () => {
  it("are Good exactly when the score gives full marks for a steady week", () => {
    const parts = new Map(scoreWeek(input(), week[0]).parts.map((p) => [p.label, p]));
    for (const r of habitRows(input(), week[0])) expect([r.label, r.ok, parts.get(r.label)!.points]).toEqual([r.label, true, parts.get(r.label)!.max]);
  });
  it("names one fix, workouts first when on track and food first when not", () => {
    const rows = habitRows(input({ sessions: week.slice(0, 3), food: week.map((day) => ({ day, kcal: 2840, protein: 180 })) }), week[0]);
    expect(rows.map((r) => r.word)).toEqual(["Short", "Good", "Good", "Over", "Good"]);
    expect(focusOf(rows, { verdict: judge(real, 15, -0.5, T), tooFast: false }, { onBreak: false }).title).toBe("Fit in your next workout");
    expect(focusOf(rows, { verdict: judge(real.map((s) => ({ ...s, fatKg: 21 })), 15, -0.5, T), tooFast: false }, { onBreak: false }).title).toBe("Bring your calories back to target");
  });
  it("never asks for a workout you've already done today", () => {
    const track = { verdict: judge(real, 15, -0.5, T), tooFast: false };
    const short = input({ sessions: week.slice(0, 3) });
    expect(focusOf(habitRows(short, week[0]), track, { onBreak: true, trainedToday: true }).title).toBe("Today's workout is done");
    expect(focusOf(habitRows(short, week[0]), track, { onBreak: true }).key).toBe("workouts");
    expect(focusOf(habitRows(short, week[0]), track, { onBreak: true, sick: true }).key).toBe("rest");
  });
  it("a break sets its own workout target", () => {
    const brk = [{ start_date: "2026-12-23", end_date: "2027-01-06", workouts_per_week: 3 }];
    expect(habitRows(input({ sessions: week.slice(0, 3), breaks: brk }), week[0])[0]).toMatchObject({ value: "3 done", ok: true });
  });
  it("shows no verdict when nothing was logged", () => expect(habitRows(input({ sleep: [], food: [] }), week[0]).filter((r) => r.ok == null).map((r) => r.key)).toEqual(["sleep", "protein", "calories"]));
});
