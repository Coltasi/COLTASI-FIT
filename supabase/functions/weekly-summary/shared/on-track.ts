// COPY of src/lib/on-track.ts, made by npm run sync:email. Don't edit it here.
/**
 * "Am I on track?" in one place. Body fat is the goal; weight follows from it, and muscle has to hold.
 * Judged on the six-week trend, so one odd Tanita reading can't flip the answer.
 * No database here: the weekly email runs a copy of this file (npm run sync:email).
 */
import { TREND_DAYS, onPace, trendRate } from "./trend.ts";
import { addDays, daysBetween } from "./dates.ts";
import { weightAtGoal } from "./on-track-weight.ts";

export type BodyScan = { day: string; kg: number; fatPct: number; fatKg: number; muscleKg: number | null };
export type Verdict = {
  state: "yes" | "reached" | "slow" | "flat" | "muscle" | "unknown";
  /** The big word: "Yes", "Not yet" or "Too early to say". */
  title: string; line: string;
  /** One short line for Today. */
  short: string;
  good: boolean | null;
};
export type OnTrack = {
  goalPct: number; goalKg: number; now: BodyScan; points: BodyScan[]; verdict: Verdict;
  /** Losing more than 1% of body weight a week: that's where muscle goes. */
  tooFast: boolean;
};
export type Goal = { phase: string; goalPct: number | null; targetRate: number | null };
type N = number | string;
export type ScanRow = { scanned_on: string; weight_kg: N; body_fat_pct: N; fat_mass_kg: N | null; muscle_mass_kg: N | null };

/** The newest scan can't be older than this to say anything about now. */
const FRESH_DAYS = 21;
/** Muscle trending down faster than this (kg a week) is more than scan noise. */
const MUSCLE_DROP = 0.25;

export function judge(scans: BodyScan[], goalPct: number, targetRate: number, today: string): Verdict {
  const points = scans.filter((s) => s.day <= today).sort((a, b) => (a.day < b.day ? -1 : 1));
  const now = points.at(-1);
  const trend = (pick: (s: BodyScan) => number | null) =>
    trendRate(points.flatMap((s) => { const v = pick(s); return v == null ? [] : [{ measured_on: s.day, weight_kg: v }]; }), today);
  if (now && now.fatPct <= goalPct) return { state: "reached", title: "Yes", line: `You've hit your ${goalPct}% goal.`, short: `${goalPct}% body fat reached`, good: true };
  const fat = trend((s) => s.fatKg), muscle = trend((s) => s.muscleKg);
  if (!now || fat == null || daysBetween(now.day, today) > FRESH_DAYS)
    return { state: "unknown", title: "Too early to say", line: "Add a Tanita scan and your trend shows here.", short: "Add a Tanita scan to see", good: null };
  const falling = onPace(fat, targetRate) === true;
  if (muscle != null && muscle <= -MUSCLE_DROP && fat < 0) return { state: "muscle", title: "Not yet", line: "Fat is coming off, but so is muscle.", short: "Muscle is dropping too", good: false };
  if (falling) return { state: "yes", title: "Yes", line: "You're losing fat and keeping your muscle.", short: "Fat is down, muscle is holding", good: true };
  if (fat < -0.05) return { state: "slow", title: "Not yet", line: "Fat is coming off, but slower than you planned.", short: "Fat is coming off slowly", good: false };
  return { state: "flat", title: "Not yet", line: "Your body fat isn't coming down.", short: "Body fat isn't moving", good: false };
}

/** null when there's nothing to judge: no body fat goal, not cutting, or no scan yet. */
export function onTrackFrom(rows: ScanRow[], today: string, p: Goal): OnTrack | null {
  if (p.phase !== "cut" || !p.goalPct) return null;
  const scans = rows.map((s): BodyScan => {
    const kg = Number(s.weight_kg), fatPct = Number(s.body_fat_pct);
    return { day: s.scanned_on, kg, fatPct, fatKg: s.fat_mass_kg == null ? (kg * fatPct) / 100 : Number(s.fat_mass_kg), muscleKg: s.muscle_mass_kg == null ? null : Number(s.muscle_mass_kg) };
  }).filter((s) => s.day <= today).sort((a, b) => (a.day < b.day ? -1 : 1));
  const now = scans.at(-1);
  if (!now) return null;
  const recent = scans.filter((s) => s.day >= addDays(today, -TREND_DAYS));
  const rate = p.targetRate != null && p.targetRate < 0 ? p.targetRate : -0.5;
  const weight = trendRate(scans.map((s) => ({ measured_on: s.day, weight_kg: s.kg })), today);
  return {
    goalPct: p.goalPct, goalKg: weightAtGoal(now, p.goalPct), now, points: recent.length >= 2 ? recent : scans.slice(-6),
    verdict: judge(scans, p.goalPct, rate, today), tooFast: weight != null && weight <= -now.kg / 100,
  };
}

/** Whether offering a new calorie target would go against the verdict: leave it alone while it's working, and never cut when muscle or speed is the problem. */
export function targetFits(t: Pick<OnTrack, "verdict" | "tooFast"> | null, next: number, current: number): boolean {
  if (!t) return true;
  if (t.tooFast || t.verdict.state === "muscle") return next > current;
  return t.verdict.good !== true;
}

export type HabitRow = { key: "workouts" | "sleep" | "protein" | "calories" | "steps"; label: string; value: string; ok: boolean | null; word: string };

/** The one thing to work on, the same on every screen, in every Coach message and in the weekly email. */
export type Focus = { key: "rest" | "food" | "protein" | "workouts" | "sleep" | "steps" | "keep"; title: string; line: string };

/** Sick comes first, then losing too fast, then the habit most worth fixing (food first when fat isn't coming off), else keep going. */
export function focusOf(rows: HabitRow[], t: Pick<OnTrack, "verdict" | "tooFast"> | null, o: { onBreak: boolean; sick?: boolean; trainedToday?: boolean }): Focus {
  if (o.sick) return { key: "rest", title: "Rest today", line: "Don't chase anything until you're over it. The rest can wait." };
  if (t?.tooFast) return { key: "food", title: "Eat a bit more", line: "You're losing more than 1% a week, and that's where muscle goes. Get back up to your target." };
  const v = t?.verdict ?? null;
  const off = v?.good === false;
  const order: HabitRow["key"][] = off ? ["calories", "protein", "workouts", "sleep", "steps"] : ["workouts", "protein", "calories", "sleep", "steps"];
  const miss = order.map((k) => rows.find((r) => r.key === k)).find((r) => r?.ok === false && !(r.key === "workouts" && o.trainedToday));
  const calm = rows.find((r) => r.key === "calories")?.ok ? " Leave your calories where they are." : "";
  switch (miss?.key) {
    case "workouts": return o.onBreak
      ? { key: "workouts", title: "Fit in a short workout", line: `Whatever bell you have is enough. Showing up is the win on holiday.${calm}` }
      : { key: "workouts", title: "Fit in your next workout", line: `It's the thing most worth fixing this week.${calm}` };
    case "calories": return miss.word === "Over"
      ? { key: "food", title: "Bring your calories back to target", line: "You've been over this week. Start today, you've got this." }
      : { key: "food", title: "Eat closer to your target", line: "You've been well under this week, and that's where muscle goes." };
    case "protein": return { key: "protein", title: "Get your protein in every day", line: "It's what keeps your muscle while the fat comes off." };
    case "sleep": return { key: "sleep", title: "Get to bed earlier", line: "You're averaging under 7 hours. Sleep is when the work pays off." };
    case "steps": return { key: "steps", title: "Get your steps back up", line: "You're averaging under 10,000 a day." };
  }
  // The week only counts finished days, so today's workout would otherwise be asked for again.
  if (o.trainedToday && rows.some((r) => r.key === "workouts" && r.ok === false)) return { key: "keep", title: "Today's workout is done", line: `That was the thing to fix. Nothing else to change.${calm}` };
  if (off) return v?.state === "muscle"
    ? { key: "keep", title: "Protect your muscle", line: `Your habits look good, so don't cut calories further.${o.onBreak ? "" : " Push your sets close to failure."}` }
    : { key: "keep", title: "Stay with it", line: "Your week looks good. Keep it up and check again after your next scan." };
  return { key: "keep", title: "Keep doing this", line: "Everything's where it should be this week. Lock it in." };
}
