/**
 * Food-tab Coach: one instruction for today. The week, and whether muscle is holding, are judged on Progress (lib/on-track).
 * Protein is a floor (hitting or passing it is good), calories are a target.
 */

import { proteinHit, kcalOnTarget } from "./rules";

const fmt = (n: number) => Math.round(n).toLocaleString("en-US");

/** Today's one Coach line on the Food card. null when there's nothing useful to say yet. */
export function todayLine(o: {
  hour: number; trained: boolean; kcal: number; targetKcal: number | null; protein: number; targetProtein: number | null;
  /** Calories today that came from Eating out estimates. */
  guessed?: number;
}): string | null {
  const { hour, trained, kcal, targetKcal: tK, protein, targetProtein: tP } = o;
  if (!tK || kcal <= 0) return null;
  const left = Math.round(tK - kcal);
  const late = hour >= 20;

  if (tP && !proteinHit(protein, tP)) {
    const p = Math.round(tP - protein);
    if (late) return `${p} g protein short. Close it with a shake or Greek yogurt before bed.`;
    return `${p} g protein to go. Build your next meal around it.`;
  }
  // No stock "protein's locked in" opener: the macro bar already shows protein hit.
  const lead = "";
  if (kcalOnTarget(kcal, tK)) return `${lead} Calories on target. Clean day.`.trim();
  // A guessed meal can easily be a quarter out, so it can't put the day over by itself.
  if (left < 0 && -left <= (o.guessed ?? 0) * 0.25) return `${lead} About on target. One meal was an estimate, so treat the number as rough.`.trim();
  if (left < 0) return `${lead} ${fmt(-left)} over. One day doesn't decide anything, the week does.`.trim();
  if (late) {
    if (trained) return `${lead} You lifted today, so have a ~${left > 900 ? 400 : 300} kcal carb snack before bed. The rest you can let go.`.trim();
    return `${lead} Rest day, so ${fmt(left)} short is fine. Call it a day.`.trim();
  }
  return trained
    ? `${lead} ${fmt(left)} kcal to go. Put the carbs around your training.`.trim()
    : `${lead} ${fmt(left)} kcal to go. Fill it with carbs and fats.`.trim();
}
