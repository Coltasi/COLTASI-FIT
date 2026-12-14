/**
 * Assisted lifts: the number on the stack is help, not load, so LESS is harder.
 * Every "which set was heavier" comparison goes through here.
 */
import { exerciseKey } from "./exercise-match";

const ASSISTED = new Set(["Negative Pull-Ups", "Assisted Pull-Ups", "Assisted Dips"].map(exerciseKey));
export const isAssisted = (name: string) => ASSISTED.has(exerciseKey(name));

/** Higher is always harder. */
export const score = (kg: number, assisted: boolean) => (assisted ? -kg : kg);

/** The hardest logged weight. 0 or blank is bodyweight: ignored for loaded lifts, the best there is for assisted ones. */
export function topKg(weights: (number | string | null)[], assisted: boolean): number | null {
  const ws = weights.filter((x) => x != null).map(Number).filter((x) => (assisted ? x >= 0 : x > 0));
  return ws.length ? (assisted ? Math.min(...ws) : Math.max(...ws)) : null;
}
