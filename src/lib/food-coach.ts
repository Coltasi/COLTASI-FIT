/**
 * Food-tab Coach: one instruction for today, plus a weekly "muscle check".
 * Protein is a floor (hitting or passing it is good), calories are a target.
 * Muscle loss risk comes from the week, never a single day.
 */

export type DayFull = { day: string; kcal: number; protein: number };

/** Protein counts as hit within 5% of the target (171 g of 180). */
export const proteinHitAt = (target: number) => target * 0.95;

const fmt = (n: number) => Math.round(n).toLocaleString("en-US");

/** Today's one Coach line on the Food card. null when there's nothing useful to say yet. */
export function todayLine(o: {
  hour: number; trained: boolean; kcal: number; targetKcal: number | null; protein: number; targetProtein: number | null; holiday: boolean;
}): string | null {
  const { hour, trained, kcal, targetKcal: tK, protein, targetProtein: tP } = o;
  if (!tK || kcal <= 0) return null;
  const left = Math.round(tK - kcal);
  const late = hour >= 20;

  if (tP && protein < tP) {
    const p = Math.round(tP - protein);
    if (late) return `${p} g protein short. Close it with a shake or Greek yogurt before bed.`;
    return `${p} g protein to go. Build your next meal around it.`;
  }
  // No stock "protein's locked in" opener: the macro bar already shows protein hit.
  const lead = "";
  if (Math.abs(left) <= 150) return `${lead} Calories on target. Clean day.`.trim();
  if (left < -150) return `${lead} ${fmt(-left)} over. One day doesn't decide anything, the week does.`.trim();
  if (o.holiday) return `${lead} ${fmt(left)} left at maintenance. Eat normally.`.trim();
  if (late) {
    if (trained) return `${lead} You lifted today, so have a ~${left > 900 ? 400 : 300} kcal carb snack before bed. The rest you can let go.`.trim();
    return `${lead} Rest day, so ${fmt(left)} short is fine. Call it a day.`.trim();
  }
  return trained
    ? `${lead} ${fmt(left)} kcal to go. Put the carbs around your training.`.trim()
    : `${lead} ${fmt(left)} kcal to go. Fill it with carbs and fats.`.trim();
}

export type LiftTrend = "up" | "holding" | "slipping";

/** From each lift's last two sessions in the window: slipping when 2+ lifts dropped 5% or more and drops beat gains. */
export function liftTrend(perExercise: { top: number | null; date: string }[][], since: string): LiftTrend | null {
  let up = 0, down = 0, seen = 0;
  for (const sessions of perExercise) {
    const s = sessions.filter((x) => x.top != null && x.top > 0).sort((a, b) => (a.date < b.date ? -1 : 1));
    if (s.length < 2 || s.at(-1)!.date < since) continue;
    const cur = s.at(-1)!.top!, prev = s.at(-2)!.top!;
    seen++;
    if (cur < prev * 0.95) down++;
    else if (cur > prev) up++;
  }
  if (!seen) return null;
  if (down >= 2 && down > up) return "slipping";
  return up > down ? "up" : "holding";
}

export type MuscleCheck = {
  ok: boolean;
  title: string;
  advice: string | null;
  avgKcal: number | null;
  rateKgWeek: number | null;
  lifts: LiftTrend | null;
  proteinHit: number;
  proteinDays: number;
};

/** The weekly guardrail: fast weight loss, slipping lifts, a very big deficit or missed protein turn it red. */
export function muscleCheck(o: {
  fullDays: DayFull[]; rateKgWeek: number | null; currentKg: number | null; lifts: LiftTrend | null;
  burn: number | null; targetKcal: number | null; targetProtein: number | null;
}): MuscleCheck | null {
  const { fullDays, rateKgWeek, currentKg, lifts, burn, targetKcal: tK, targetProtein: tP } = o;
  if (fullDays.length < 3) return null;
  const avg = fullDays.reduce((s, d) => s + d.kcal, 0) / fullDays.length;
  const proteinHit = tP ? fullDays.filter((d) => d.protein >= proteinHitAt(tP)).length : 0;
  const pctWeek = rateKgWeek != null && currentKg ? (rateKgWeek / currentKg) * 100 : null;

  const fast = pctWeek != null && pctWeek <= -1;
  const slipping = lifts === "slipping";
  const bigGap = burn != null && burn - avg > 1000;
  const lowProtein = !!tP && proteinHit < Math.ceil(fullDays.length / 2);
  const eatAt = tK ? fmt(tK) : null;

  let advice: string | null = null;
  if (slipping && (fast || bigGap)) advice = `Losing fast and lifts are slipping. Eat ${eatAt ?? "more"} for the next 3 days, carbs around training.`;
  else if (slipping) advice = `Lifts are slipping. Eat at your ${eatAt ?? ""} target for the next 3 days, carbs around training.`.replace("  ", " ");
  else if (fast) advice = `Dropping more than 1% a week. Add about 300 kcal a day until it slows.`;
  else if (bigGap) advice = `Averaging ${fmt(burn! - avg)} under your burn. Eat closer to ${eatAt ?? "your target"}.`;
  else if (lowProtein) advice = `Protein hit on only ${proteinHit} of ${fullDays.length} days. Get ${tP} g every day.`;

  const ok = advice == null;
  return {
    ok,
    title: ok ? "Muscle check: on track" : !slipping && !fast && !bigGap ? "Muscle check: protein short" : "Muscle check: eat more",
    advice,
    avgKcal: Math.round(avg),
    rateKgWeek,
    lifts,
    proteinHit,
    proteinDays: fullDays.length,
  };
}
