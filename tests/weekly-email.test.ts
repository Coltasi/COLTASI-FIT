import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SHARED, TO, copyOf } from "../scripts/sync-email.mjs";
import { buildWeek, type Raw } from "../supabase/functions/weekly-summary/week";
import { renderEmail } from "../supabase/functions/weekly-summary/render";
import { focusOf, onTrackFrom } from "@/lib/on-track";
import { habitRows } from "@/lib/score";
import { addDays } from "@/lib/dates";

const T = "2027-01-03"; // a Sunday
const days = Array.from({ length: 7 }, (_, i) => addDays(T, i - 7));
const goal = { phase: "cut", goalPct: 15, targetRate: -0.5 };
const scans = [-35, -21, -7, -1].map((d, i) => ({ scanned_on: addDays(T, d), weight_kg: 99 - i * 0.6, body_fat_pct: 21.5 - i * 0.7, fat_mass_kg: 21.3 - i * 0.8, muscle_mass_kg: 74 }));
const raw = (o: Partial<Raw> = {}): Raw => ({
  sessions: [days[0], days[2], days[4], T].map((d, i) => ({ id: `s${i}`, kind: "gym", title: "Push", session_date: d })),
  exercises: [], sleep: days.map((d, i) => ({ night_of: d, hours: i === 1 ? 6 : 7.5 })), steps: days.map((day) => ({ day, steps: 11000 })),
  food: days.map((day) => ({ id: day, day, name: "Day", kcal: 2400, protein_g: 190, carbs_g: 200, fat_g: 80 })),
  scans, weighIns: [], mind: [], evenings: [], sickDays: [], breaks: [], goal, kcalTarget: 2500, proteinTarget: 180, ...o,
});

describe("weekly email", () => {
  it("runs the app's rules, not an old copy of them (npm run sync:email)", () => {
    for (const n of SHARED) expect(readFileSync(`${TO}/${n}.ts`, "utf8"), n).toBe(copyOf(n));
  });
  it("covers the last seven finished days and says what the app says", () => {
    const w = buildWeek(raw(), T);
    expect([w.from, w.to]).toEqual(["2026-12-27", "2027-01-02"]);
    expect(w.nights.map((n) => n.day)[0]).toBe("Sun");
    const rows = habitRows({ sessions: days.filter((_, i) => i % 2 === 0 && i < 5), hardSets: [], sleep: days.map((day, i) => ({ day, hours: i === 1 ? 6 : 7.5 })), food: days.map((day) => ({ day, kcal: 2400, protein: 190 })), steps: days.map((day) => ({ day, steps: 11000 })), sickDays: [], breaks: [], kcalTarget: 2500, proteinTarget: 180 }, days[0]);
    expect(w.rows).toEqual(rows);
    const track = onTrackFrom(scans, T, goal);
    expect(w.todo[0]).toEqual(focusOf(rows, track, { onBreak: false, trainedToday: true }));
    expect(w.track!.verdict).toEqual(track!.verdict);
  });
  it("asks for nothing but rest when sick", () => {
    const w = buildWeek(raw({ sleep: [], mind: [{ day: T, mood: 4, energy: 2, anxiety: 4, sick: true }] }), T);
    expect(w.todo.map((x) => x.title)).toEqual(["Rest today"]);
  });
  it("never compares holiday bells with gym weights, or asks for gym lifts on a break", () => {
    const set = (kg: number) => [{ weight_kg: kg, reps: 8, done: true, effort: "hard" }];
    const ex = (session_id: string, kg: number) => ({ session_id, exercise_id: "e", name: "Row", skipped_reason: null, owed_cleared: null, sets: set(kg) });
    const sessions = [{ id: "old", kind: "gym", title: null, session_date: addDays(T, -12) }, { id: "new", kind: "kettlebell", title: null, session_date: days[3] }];
    const exercises = [ex("old", 60), ex("new", 16)];
    expect(buildWeek(raw({ sessions, exercises }), T).todo.some((x) => x.title === "Win back Row")).toBe(true);
    const w = buildWeek(raw({ sessions, exercises, breaks: [{ start_date: days[1], end_date: addDays(T, 3), workouts_per_week: 3 }] }), T);
    expect(w.downs).toEqual([]);
    expect(w.todo.some((x) => x.title === "Win back Row")).toBe(false);
  });
  it("is readable, sends no numbers to a chart site, and copes with an empty week", () => {
    const full = renderEmail(buildWeek(raw(), T), false);
    expect(full.html).not.toContain("quickchart");
    const sizes = [...full.html.matchAll(/font-size:(\d+)px/g)].map((m) => Number(m[1])).filter((n) => n > 1);
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(15);
    const none = renderEmail(buildWeek(raw({ sessions: [], sleep: [], steps: [], food: [], scans: [] }), T), false);
    expect(none.html).not.toMatch(/NaN|undefined|null/);
    expect(full.html).not.toMatch(/NaN|undefined|null/);
  });
});
