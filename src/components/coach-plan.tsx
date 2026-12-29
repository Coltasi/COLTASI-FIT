/** The signals stored with a Coach read, and the next-time change they imply for a lift. */
import { nearestBell } from "@/lib/bells";
import { isAssisted } from "@/lib/load";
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
export function liftChange(l: Pick<LiftSignal, "name" | "call" | "bodyweight" | "top" | "nextKg">, units: Units) {
  const u = unit(units);
  const noKg = l.bodyweight || l.nextKg == null;
  if (isAssisted(l.name) && !noKg && (l.call === "up" || l.call === "back_off")) {
    // Reads saved before assisted lifts were understood point the wrong way: drop those.
    if (l.top == null || (l.call === "up" ? l.nextKg! >= l.top : l.nextKg! <= l.top)) return null;
    const text = `${w(l.top, units)} → ${w(l.nextKg!, units)} ${u} help`;
    return { tone: l.call === "up" ? "up" as const : "down" as const, text, short: `${w(l.nextKg!, units)} ${u} help` };
  }
  if (l.call === "up") return { tone: "up" as const, text: noKg ? "+2 reps" : `${w(l.top, units)} → ${w(l.nextKg, units)} ${u}`, short: noKg ? "↑ +2 reps" : `↑ ${w(l.nextKg, units)} ${u}` };
  if (l.call === "back_off") return { tone: "down" as const, text: noKg ? "Drop a set" : `${w(l.top, units)} → ${w(l.nextKg, units)} ${u}`, short: noKg ? "↓ Drop a set" : `↓ ${w(l.nextKg, units)} ${u}` };
  return null;
}

/**
 * The Coach's tag for a lift in the workout you're about to do, and the weight it fills in.
 * With `bells` (a kettlebell workout on a break) it only ever points at a bell you have with you.
 */
export function liftTag(call: LiftSignal | null, lastKg: number | null, bells: number[] | null, units: Units) {
  const change = call ? liftChange(call, units) : null;
  const tag = call && change ? { tone: change.tone, text: change.short, kg: call.bodyweight ? null : call.nextKg } : null;
  const wanted = tag?.kg || lastKg;
  if (!bells || !wanted) return tag;
  const kg = nearestBell(wanted, bells);
  if (kg === lastKg) return null;
  return kg === tag?.kg ? tag : { tone: kg > (lastKg ?? 0) ? "up" as const : "down" as const, text: `Use ${w(kg, units)} ${unit(units)}`, kg };
}
