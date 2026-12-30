/**
 * "Am I on track?" in one place. Body fat is the goal; weight follows from it, and muscle has to hold.
 * Judged on the six-week trend, so one odd Tanita reading can't flip the answer.
 */
import type { Supa } from "@/lib/data";
import { TREND_DAYS, onPace, trendRate } from "@/lib/coach";
import { addDays, daysBetween } from "@/lib/dates";
import type { Num } from "@/lib/rows";
import { weightAtGoal } from "@/lib/on-track-weight";

export type BodyScan = { day: string; kg: number; fatPct: number; fatKg: number; muscleKg: number | null };
export type Verdict = {
  state: "yes" | "reached" | "slow" | "flat" | "muscle" | "unknown";
  /** The big word: "Yes", "Not yet" or "Too early to say". */
  title: string; line: string;
  /** One short line for Today. */
  short: string;
  good: boolean | null;
};
export type OnTrack = { goalPct: number; goalKg: number; now: BodyScan; points: BodyScan[]; verdict: Verdict };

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
export async function getOnTrack(supabase: Supa, today: string, p: { phase: string; goalPct: number | null; targetRate: number | null }): Promise<OnTrack | null> {
  if (p.phase !== "cut" || !p.goalPct) return null;
  const cols = "scanned_on, weight_kg, body_fat_pct, fat_mass_kg, muscle_mass_kg";
  const { data } = await supabase.from("scans").select(cols).lte("scanned_on", today).not("weight_kg", "is", null).not("body_fat_pct", "is", null)
    .order("scanned_on", { ascending: false }).limit(30);
  const scans = ((data ?? []) as { scanned_on: string; weight_kg: Num; body_fat_pct: Num; fat_mass_kg: Num | null; muscle_mass_kg: Num | null }[]).map((s): BodyScan => {
    const kg = Number(s.weight_kg), fatPct = Number(s.body_fat_pct);
    return { day: s.scanned_on, kg, fatPct, fatKg: s.fat_mass_kg == null ? (kg * fatPct) / 100 : Number(s.fat_mass_kg), muscleKg: s.muscle_mass_kg == null ? null : Number(s.muscle_mass_kg) };
  }).reverse();
  const now = scans.at(-1);
  if (!now) return null;
  const recent = scans.filter((s) => s.day >= addDays(today, -TREND_DAYS));
  const rate = p.targetRate != null && p.targetRate < 0 ? p.targetRate : -0.5;
  return { goalPct: p.goalPct, goalKg: weightAtGoal(now, p.goalPct), now, points: recent.length >= 2 ? recent : scans.slice(-6), verdict: judge(scans, p.goalPct, rate, today) };
}

export type HabitRow = { key: "workouts" | "sleep" | "protein" | "calories" | "steps"; label: string; value: string; ok: boolean | null; word: string };

/** The Coach's one instruction: the thing most worth fixing, or keep going. Food first when the fat trend is off. */
export function oneFix(rows: HabitRow[], v: Verdict | null, onBreak: boolean): { title: string; line: string } {
  const off = v?.good === false;
  const order: HabitRow["key"][] = off ? ["calories", "protein", "workouts", "sleep", "steps"] : ["workouts", "protein", "calories", "sleep", "steps"];
  const miss = order.map((k) => rows.find((r) => r.key === k)).find((r) => r?.ok === false);
  const calm = rows.find((r) => r.key === "calories")?.ok ? " Leave your calories where they are." : "";
  switch (miss?.key) {
    case "workouts": return onBreak
      ? { title: "Fit in a short workout", line: `Whatever bell you have is enough. Showing up is the win on holiday.${calm}` }
      : { title: "Fit in your next workout", line: `It's the one thing holding your week back.${calm}` };
    case "calories": return miss.word === "Over"
      ? { title: "Bring your calories back to target", line: "You've been over this week. Start today, you've got this." }
      : { title: "Eat closer to your target", line: "You've been well under this week, and that's where muscle goes." };
    case "protein": return { title: "Get your protein in every day", line: "It's what keeps your muscle while the fat comes off." };
    case "sleep": return { title: "Get to bed earlier", line: "You're averaging under 7 hours. Sleep is when the work pays off." };
    case "steps": return { title: "Get your steps back up", line: "You're averaging under 10,000 a day." };
  }
  if (off) return v?.state === "muscle"
    ? { title: "Protect your muscle", line: "Your habits look good, so push your sets close to failure and don't cut calories further." }
    : { title: "Stay with it", line: "Your week looks good. Keep it up and check again after your next scan." };
  return { title: "Keep doing this", line: "Everything's where it should be this week. Lock it in." };
}
