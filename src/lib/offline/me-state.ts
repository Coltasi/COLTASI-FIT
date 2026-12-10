import type { CheckInRow, EveningRow, StackItem } from "@/lib/mind";
import type { SkipDayReason } from "@/lib/skip-day";
import type { Units } from "@/lib/units";
import type { Op } from "./types";

/** The phone's copy of check-ins, Mind, sleep, weigh-ins and steps: what those screens draw from with no signal. */
export type MeKit = {
  savedOn: string;
  units: Units;
  checkins: CheckInRow[];
  evenings: EveningRow[];
  items: StackItem[];
  ticks: { item_id: string; day: string }[];
  sleep: { night_of: string; hours: number; wake_feeling: string | null; flags: string[]; note: string | null; source: string | null }[];
  weighIns: { day: string; kg: number }[];
  /** Days with a scan that included weight (counts as that day's weigh-in). */
  scanDays: string[];
  steps: { day: string; steps: number }[];
};

const upsert = <T,>(rows: T[], same: (r: T) => boolean, make: (old: T | undefined) => T) => {
  const old = rows.find(same);
  return old ? rows.map((r) => (r === old ? make(old) : r)) : [...rows, make(undefined)];
};

/** Applies one change to the phone's copy. Pure, so it can be replayed over a fresh copy from the server. */
export function applyMeOp(k: MeKit, op: Op): MeKit {
  switch (op.a) {
    case "morning": {
      let sleep = k.sleep;
      if (op.sleep) {
        const s = op.sleep;
        sleep = upsert(sleep, (r) => r.night_of === s.night, (old) => ({
          night_of: s.night, hours: s.hours, wake_feeling: s.wake_feeling, flags: s.flags, note: old?.note ?? null,
          source: old?.source === "garmin" && Math.abs(old.hours - s.hours) < 0.05 ? "garmin" : "manual",
        }));
      } else if (op.wake) {
        const w = op.wake;
        sleep = sleep.map((r) => (r.night_of === w.night ? { ...r, wake_feeling: w.wake_feeling } : r));
      }
      return {
        ...k, sleep,
        checkins: upsert(k.checkins, (r) => r.day === op.day, (old) => ({ side_effects: [], notes: null, ...old, ...op.mind, day: op.day })),
      };
    }
    case "wake":
      return { ...k, sleep: k.sleep.map((r) => (r.night_of === op.night ? { ...r, wake_feeling: r.wake_feeling ?? op.wake_feeling } : r)) };
    case "mindCheckin":
      return { ...k, checkins: upsert(k.checkins, (r) => r.day === op.day, (old) => ({ ...old, ...op.mind, day: op.day })) };
    case "tick": {
      const rest = k.ticks.filter((t) => !(t.item_id === op.itemId && t.day === op.day));
      return { ...k, ticks: op.on ? [...rest, { item_id: op.itemId, day: op.day }] : rest };
    }
    case "stackItem":
      return { ...k, items: upsert(k.items, (i) => i.id === op.item.id, (old) => ({ started_on: op.day, stopped_on: null, ...old, ...op.item })) };
    case "stackStop":
      return { ...k, items: k.items.map((i) => (i.id === op.itemId ? { ...i, stopped_on: op.restart ? null : op.day } : i)) };
    case "evening":
    case "eveningNote": {
      const patch = op.a === "evening" ? { [op.field]: op.value } : { [`${op.field}_note`]: op.note.trim() || null };
      return {
        ...k,
        evenings: upsert(k.evenings, (r) => r.day === op.day, (old) => ({ enjoyed: null, connected: null, spoke_up: null, stress: null, ...old, ...patch, day: op.day })),
      };
    }
    case "sleep": {
      const { night, ...s } = op.sleep;
      return {
        ...k,
        sleep: upsert(k.sleep, (r) => r.night_of === night, (old) => ({
          ...s, night_of: night, source: old?.source === "garmin" && Math.abs(old.hours - s.hours) < 0.05 ? "garmin" : "manual",
        })),
      };
    }
    case "weigh":
      return { ...k, weighIns: upsert(k.weighIns, (r) => r.day === op.day, () => ({ day: op.day, kg: op.kg })) };
    case "steps":
      return { ...k, steps: upsert(k.steps, (r) => r.day === op.day, () => ({ day: op.day, steps: op.steps })) };
    case "stepsDelete":
      return { ...k, steps: k.steps.filter((r) => r.day !== op.day) };
    default:
      return k;
  }
}

export type SkipMark = { reason: SkipDayReason; note: string | null; dayName: string | null };

/** The latest unsent rest or skip change for a day: a mark, "undone", or null when there's none waiting. */
export function queuedSkip(ops: Op[], day: string): SkipMark | "undone" | null {
  let out: SkipMark | "undone" | null = null;
  for (const op of ops) {
    if (op.a === "skipDay" && op.date === day) out = { reason: op.reason as SkipDayReason, note: op.note.trim() || null, dayName: op.dayName };
    if (op.a === "undoSkipDay" && op.date === day) out = "undone";
  }
  return out;
}
