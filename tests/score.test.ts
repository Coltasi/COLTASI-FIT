import { describe, expect, it } from "vitest";
import { scoreWeek, scoreSummary, type ScoreInput } from "../src/lib/score";
import { addDays } from "../src/lib/dates";

const FROM = "2026-12-20";
const week = Array.from({ length: 7 }, (_, i) => addDays(FROM, i));
const perfect: ScoreInput = {
  sessions: week.slice(0, 4),
  hardSets: Array(45).fill(FROM),
  sleep: week.map((day) => ({ day, hours: 7.5 })),
  food: week.map((day) => ({ day, kcal: 2400, protein: 180 })),
  steps: week.map((day) => ({ day, steps: 10000 })),
  sickDays: [], breaks: [], kcalTarget: 2500, proteinTarget: 180,
};

describe("weekly score", () => {
  it("gives 100 for a full week with 4 workouts", () => expect(scoreWeek(perfect, FROM).total).toBe(100));
  it("gives 0 with nothing logged", () => expect(scoreWeek({ ...perfect, sessions: [], hardSets: [], sleep: [], food: [], steps: [] }, FROM).total).toBe(0));
  it("counts an unlogged food day as zero", () => expect(scoreWeek({ ...perfect, food: perfect.food.slice(1) }, FROM).total).toBeLessThan(100));
  it("lowers the workout target for sick days", () =>
    expect(scoreWeek({ ...perfect, sessions: week.slice(0, 2), hardSets: Array(23).fill(FROM), sickDays: week.slice(3, 5) }, FROM).total).toBe(100));
  it("uses full Sunday weeks for the trend", () => expect(scoreSummary(perfect, "2026-12-27").weeks.at(-1)).toEqual({ from: FROM, total: 100 }));
});
