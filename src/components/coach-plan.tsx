/** The signals stored with a Coach read, and the next-time change they imply for a lift. */
import { w, unit, type Units } from "@/lib/units";
import type { LiftSignal, SleepSignal, DayDue } from "@/lib/coach-signals";

export type PlanSignals = {
  kind: "session" | "weigh_in" | "scan";
  liftsFor: string | null;
  lifts: LiftSignal[];
  splitDue: DayDue[];
  sleep: SleepSignal;
  weight?: { lines: string[]; latestKg: number | null; rateKgWeek: number | null; targetKgWeek: number | null; behind: boolean } | null;
};

/** What a lift changes to next time, or null when it stays the same. Also used by the Train screen tag. */
export function liftChange(l: Pick<LiftSignal, "call" | "bodyweight" | "top" | "nextKg">, units: Units) {
  const u = unit(units);
  const noKg = l.bodyweight || l.nextKg == null;
  if (l.call === "up") return { tone: "up" as const, text: noKg ? "+2 reps" : `${w(l.top, units)} → ${w(l.nextKg, units)} ${u}`, short: noKg ? "↑ +2 reps" : `↑ ${w(l.nextKg, units)} ${u}` };
  if (l.call === "back_off") return { tone: "down" as const, text: noKg ? "Drop a set" : `${w(l.top, units)} → ${w(l.nextKg, units)} ${u}`, short: noKg ? "↓ Drop a set" : `↓ ${w(l.nextKg, units)} ${u}` };
  return null;
}
