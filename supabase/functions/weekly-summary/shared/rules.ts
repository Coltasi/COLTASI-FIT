// COPY of src/lib/rules.ts, made by npm run sync:email. Don't edit it here.
/**
 * What counts as good, in one place. Every screen, the Coach and the score read these,
 * so the same day can't be green on one page and red on another.
 * supabase/functions/weekly-summary keeps its own copy of PROTEIN_SLACK and SLEEP_GOAL_H (Deno can't import from here).
 */

/** A day with less than this logged is unfinished, so it's left out of averages. */
export const FULL_DAY_KCAL = 1000;
export const STEP_GOAL = 10000;
export const SLEEP_GOAL_H = 7;
/** Protein counts as hit within 5% of the target (171 g of 180). */
const PROTEIN_SLACK = 0.95;
/** Calories are on target from 300 under to 100 over (2,200 to 2,600 for 2,500). */
const KCAL_UNDER = 300;
const KCAL_OVER = 100;

export const proteinHitAt = (target: number) => target * PROTEIN_SLACK;
export const proteinHit = (grams: number, target: number) => grams >= proteinHitAt(target);

export const kcalRange = (target: number) => ({ lo: target - KCAL_UNDER, hi: target + KCAL_OVER });
export const kcalOver = (kcal: number, target: number) => kcal > target + KCAL_OVER;
export function kcalOnTarget(kcal: number, target: number): boolean {
  const { lo, hi } = kcalRange(target);
  return kcal >= lo && kcal <= hi;
}
