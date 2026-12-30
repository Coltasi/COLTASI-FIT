// COPY of src/lib/score.ts, made by npm run sync:email. Don't edit it here.
/**
 * The weekly score out of 100. It only grades what you control: training, sleep, food and steps.
 * Weight and body fat are left out on purpose. Points start above a floor, so an average week isn't a 95.
 */
import { addDays, weekStartOf } from "./dates.ts";
import { SLEEP_GOAL_H, STEP_GOAL, kcalOnTarget, kcalOver, kcalRange, proteinHit, FULL_DAY_KCAL } from "./rules.ts";
import type { HabitRow } from "./on-track.ts";

export const ON_TRACK = 80;
/** Effort ratings (hard / failed) start here; earlier weeks would score unfairly low. */
export const FIRST_WEEK = "2026-11-29";
const WORKOUTS = 4;

export type ScoreInput = {
  sessions: string[];
  hardSets: string[];
  sleep: { day: string; hours: number }[];
  food: { day: string; kcal: number; protein: number }[];
  steps: { day: string; steps: number }[];
  sickDays: string[];
  breaks: { start_date: string; end_date: string; workouts_per_week: number }[];
  kcalTarget: number;
  proteinTarget: number;
};

export type Part = { label: string; value: string; points: number; max: number };
export type Score = { total: number; parts: Part[]; hasData: boolean };

const clamp = (v: number) => Math.max(0, Math.min(1, v));
const ramp = (v: number, floor: number, full: number) => clamp((v - floor) / (full - floor));
const mean = (a: number[]) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0);

/** Workouts to aim for in the seven days from `from`: a break sets its own target, and sick days only lower it when the week fell short. */
function workoutTarget(d: ScoreInput, from: string) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(from, i));
  const inWeek = (day: string) => day >= days[0] && day <= days[6];
  const brk = d.breaks.find((b) => days.filter((x) => x >= b.start_date && x <= b.end_date).length >= 4);
  const base = brk ? Math.min(brk.workouts_per_week, WORKOUTS) : WORKOUTS;
  const done = d.sessions.filter(inWeek).length;
  const sick = new Set(d.sickDays.filter(inWeek)).size;
  return { onBreak: !!brk, done, target: Math.max(1, Math.min(base, done), base - sick) };
}

/** The week's habits as plain rows: what you did, and Good, Short or Over. Same seven days and same bars as the score. */
export function habitRows(d: ScoreInput, from: string): HabitRow[] {
  const to = addDays(from, 6);
  const inWeek = (day: string) => day >= from && day <= to;
  const { done, target } = workoutTarget(d, from);
  const sleep = d.sleep.filter((s) => inWeek(s.day)).map((s) => s.hours);
  const steps = d.steps.filter((s) => inWeek(s.day)).map((s) => s.steps);
  const byDay = new Map<string, { kcal: number; protein: number }>();
  for (const f of d.food) if (inWeek(f.day)) {
    const t = byDay.get(f.day) ?? { kcal: 0, protein: 0 };
    byDay.set(f.day, { kcal: t.kcal + f.kcal, protein: t.protein + f.protein });
  }
  const full = [...byDay.values()].filter((t) => t.kcal >= FULL_DAY_KCAL);
  const hits = full.filter((t) => proteinHit(t.protein, d.proteinTarget)).length;
  const kcal = mean(full.map((t) => t.kcal));
  const row = (key: HabitRow["key"], label: string, has: boolean, value: string, ok: boolean, miss = "Short"): HabitRow =>
    has ? { key, label, value, ok, word: ok ? "Good" : miss } : { key, label, value: "No data", ok: null, word: "–" };
  const n = (v: number) => Math.round(v).toLocaleString("en-US");
  return [
    row("workouts", "Workouts", true, done >= target ? `${done} done` : `${done} of ${target}`, done >= target),
    row("sleep", "Sleep", sleep.length > 0, `${mean(sleep).toFixed(1)} h a night`, mean(sleep) >= SLEEP_GOAL_H),
    row("protein", "Protein", full.length > 0, `${hits} of ${full.length} days`, hits >= Math.ceil(full.length / 2)),
    row("calories", "Calories", full.length > 0, `${n(kcal)} a day`, kcalOnTarget(kcal, d.kcalTarget), kcalOver(kcal, d.kcalTarget) ? "Over" : "Under"),
    row("steps", "Steps", steps.length > 0, `${n(mean(steps))} a day`, mean(steps) >= STEP_GOAL),
  ];
}

/** Scores the seven days starting at `from`. */
export function scoreWeek(d: ScoreInput, from: string): Score {
  const days = Array.from({ length: 7 }, (_, i) => addDays(from, i));
  const inWeek = (day: string) => day >= days[0] && day <= days[6];

  // Holiday days can't earn hard sets with a light bell, so their share of those points goes to showing up instead.
  const breakDays = days.filter((x) => d.breaks.some((b) => x >= b.start_date && x <= b.end_date)).length;
  const gymShare = 1 - breakDays / 7;
  const hardMax = Math.round(15 * gymShare);
  const workoutMax = 40 - hardMax;

  const { onBreak, done: workouts, target } = workoutTarget(d, from);
  const hard = d.hardSets.filter(inWeek).length;
  const sleep = d.sleep.filter((s) => inWeek(s.day)).map((s) => s.hours);
  const steps = d.steps.filter((s) => inWeek(s.day)).map((s) => s.steps);

  const byDay = new Map<string, { kcal: number; protein: number }>();
  for (const f of d.food) {
    if (!inWeek(f.day)) continue;
    const t = byDay.get(f.day) ?? { kcal: 0, protein: 0 };
    byDay.set(f.day, { kcal: t.kcal + f.kcal, protein: t.protein + f.protein });
  }
  const eaten = [...byDay.values()];
  const { lo, hi } = kcalRange(d.kcalTarget);
  // A day with no food logged scores nothing, so skipping the log never helps.
  const protein = eaten.reduce((s, t) => s + ramp(t.protein, (d.proteinTarget * 2) / 3, d.proteinTarget), 0) / 7;
  const kcal = eaten.reduce((s, t) => s + clamp(1 - Math.max(lo - t.kcal, t.kcal - hi, 0) / 300), 0) / 7;

  const scale = (target / WORKOUTS) * gymShare;
  const num = (n: number) => Math.round(n).toLocaleString("en-US");
  const parts: Part[] = [
    { label: "Workouts", value: String(workouts), points: workoutMax * ramp(workouts, onBreak ? 0 : target / 2, target), max: workoutMax },
    ...(hardMax ? [{ label: "Hard sets", value: String(hard), points: hardMax * ramp(hard, 10 * scale, 45 * scale), max: hardMax }] : []),
    { label: "Sleep", value: sleep.length ? `${mean(sleep).toFixed(1)} h` : "None", points: 20 * mean(sleep.map((h) => ramp(h, 5, SLEEP_GOAL_H))), max: 20 },
    { label: "Protein", value: eaten.length ? `${num(mean(eaten.map((t) => t.protein)))} g` : "None", points: 15 * protein, max: 15 },
    { label: "Calories", value: eaten.length ? num(mean(eaten.map((t) => t.kcal))) : "None", points: 15 * kcal, max: 15 },
    { label: "Steps", value: steps.length ? num(mean(steps)) : "None", points: 10 * mean(steps.map((s) => ramp(s, 5000, STEP_GOAL))), max: 10 },
  ];
  return {
    total: Math.round(parts.reduce((s, p) => s + p.points, 0)),
    parts,
    hasData: workouts > 0 || eaten.length > 0,
  };
}

/** The last seven full days, the seven before them, and up to four full Sunday-to-Saturday weeks. */
export function scoreSummary(d: ScoreInput, today: string) {
  const now = scoreWeek(d, addDays(today, -7));
  const before = scoreWeek(d, addDays(today, -14));
  const weeks: { from: string; total: number }[] = [];
  for (let from = addDays(weekStartOf(today), -7); from >= FIRST_WEEK && weeks.length < 4; from = addDays(from, -7)) {
    const s = scoreWeek(d, from);
    if (s.hasData) weeks.unshift({ from, total: s.total });
  }
  return { now, rows: habitRows(d, addDays(today, -7)), change: before.hasData ? now.total - before.total : null, weeks };
}

export function changeLine(change: number | null): string {
  if (change == null) return "First week scored";
  if (change === 0) return "Same as before";
  return `${change > 0 ? "Up" : "Down"} ${Math.abs(change)} from before`;
}
