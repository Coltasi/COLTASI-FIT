"use client";

import type { AbMove } from "@/lib/finisher";
import { AB_FINISHER_NAME } from "@/lib/finisher";
import { DEFAULT_WARMUP_MIN, defaultWarmup } from "@/lib/warmup";
import { kvGet, kvSet } from "./idb";
import { enqueue, saveSnapshot, uuid } from "./outbox";
import type { LiveProps, NewLift } from "./types";

export type KitDay = {
  dayId: string; name: string; program: "split" | "kettlebell" | "holiday";
  lifts: { exerciseId: string; name: string; targetSets: number; repRange: string | null; subFor: string | null; added: boolean }[];
  /** The workout screen for this day, with placeholder ids (p0, p0s0, ...). */
  props: LiveProps;
};
/** Everything needed to start any workout with no signal. Refreshed whenever the app is open with signal. */
export type StartKit = {
  builtAt: number;
  today: string;
  days: KitDay[];
  custom: LiveProps;
  finishers: { name: string; moves: AbMove[]; isDefault: boolean }[];
};

const KIT_KEY = "kit";
let inflight: Promise<StartKit | null> | null = null;

export const getKit = () => kvGet<StartKit>(KIT_KEY);

/** Fetches a fresh start kit when there's signal. Never throws. */
export function refreshKit(): Promise<StartKit | null> {
  if (inflight) return inflight;
  inflight = (async () => {
    try {
      if (navigator.onLine === false) return null;
      const ctl = new AbortController();
      const t = setTimeout(() => ctl.abort(), 20_000);
      const res = await fetch("/api/offline/kit", { credentials: "same-origin", redirect: "manual", signal: ctl.signal }).finally(() => clearTimeout(t));
      if (!res.ok || res.type === "opaqueredirect") return null;
      const kit = (await res.json()) as StartKit;
      if (!Array.isArray(kit?.days)) return null;
      await kvSet(KIT_KEY, kit);
      return kit;
    } catch {
      return null;
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}

export type StartChoice = {
  /** A program day, or null for a custom workout. */
  dayId: string | null;
  /** quick: the Today screen's Start (default warm-up, finisher, cool-down). */
  quick?: boolean;
  warmup?: string | null;
  warmupMin?: number;
  /** Ab finisher on (picked during the workout). */
  finisherOn?: boolean;
  stretch?: boolean;
  cooldown?: boolean;
  /** A past day picked on the calendar. */
  date?: string | null;
};

/**
 * Starts a workout on the phone: makes its ids, saves it, and queues the start for the server.
 * Returns the new workout's id, or null if this phone has no start kit for that day yet.
 */
export async function startOnPhone(c: StartChoice): Promise<string | null> {
  const kit = await getKit();
  if (!kit) return null;
  const day = c.dayId ? kit.days.find((d) => d.dayId === c.dayId) : null;
  if (c.dayId && !day) return null;
  const base = day ? day.props : kit.custom;
  const sessionId = uuid();

  let warmup = c.warmup ?? null;
  let warmupMin = c.warmupMin ?? DEFAULT_WARMUP_MIN;
  let stretch = !!c.stretch;
  let cooldown = !!c.cooldown;
  let finisher: string | null = null;
  let moves: AbMove[] | null = null;
  if (!day) { warmup = null; warmupMin = DEFAULT_WARMUP_MIN; stretch = false; cooldown = false; }
  else if (c.quick) {
    ({ warmup, stretch } = defaultWarmup(day.program));
    // Holiday workouts carry their own finisher and skip the cool-down.
    cooldown = day.program !== "holiday";
    const f = cooldown ? kit.finishers.find((x) => x.isDefault) ?? kit.finishers[0] : null;
    if (f) { finisher = f.name; moves = f.moves.map((m) => ({ name: m.name, dose: m.dose, sets: m.sets, done: false })); }
  } else if (c.finisherOn) {
    const f = kit.finishers.find((x) => x.isDefault) ?? kit.finishers[0];
    finisher = f?.name ?? AB_FINISHER_NAME;
    moves = [];
  }

  // Real ids for every lift and set. The placeholder ids in the kit map to these.
  const idMap = new Map<string, string>();
  const exercises = base.exercises.map((e) => {
    const seId = uuid(); idMap.set(e.id, seId);
    return { ...e, id: seId, sets: e.sets.map((z) => ({ ...z, id: uuid() })) };
  });
  const lifts: NewLift[] = day ? day.lifts.map((l, i) => ({
    seId: exercises[i].id, exerciseId: l.exerciseId, name: l.name, targetSets: l.targetSets, repRange: l.repRange,
    subFor: l.subFor, added: l.added, setIds: exercises[i].sets.map((z) => z.id),
  })) : [];

  const kind = !day ? "custom" : day.program === "split" ? "split" : "kettlebell";
  const props: LiveProps = {
    ...base,
    initialOpen: null,
    exercises,
    session: {
      ...base.session, id: sessionId, kind, title: day ? day.name : "Custom workout",
      warmup, warmup_min: warmupMin, warmup_done: false, stretch, stretch_done: false, cooldown, cooldown_done: false,
      finisher: !!finisher, finisher_done: false, finisher_moves: moves ?? [], editing: false,
    },
  };
  // Saved before it's queued, so the start change lands on an existing copy.
  await saveSnapshot(props);
  await enqueue({
    a: "start", sessionId, dayId: day?.dayId ?? null, kind, title: props.session.title, date: c.date ?? null,
    warmup, warmupMin, finisher, finisherMoves: moves, stretch, cooldown, lifts,
  });
  return sessionId;
}
