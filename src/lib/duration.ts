import { muscleOf } from "./muscles";

/** The longest a workout should run, in minutes. Extras that would go past it swap something out instead. */
export const WORKOUT_CAP_MIN = 60;

/** Minutes a set takes, rest included: heavier compound lifts need longer rests. */
export function minPerSet(name: string): number {
  const k = muscleOf(name)?.kind;
  return k === "compound" ? 3 : 2;
}

/** Rough length of the whole workout: warm-up, every lift not skipped, ab finisher and cool-down. */
export function estimateMinutes(o: { lifts: { name: string; sets: number; skipped?: boolean }[]; warmupMin: number | null; finisher: boolean; cooldown: boolean }): number {
  const lifts = o.lifts.filter((l) => !l.skipped).reduce((t, l) => t + l.sets * minPerSet(l.name), 0);
  return Math.round((o.warmupMin ?? 0) + lifts + (o.finisher ? 6 : 0) + (o.cooldown ? 5 : 0));
}
