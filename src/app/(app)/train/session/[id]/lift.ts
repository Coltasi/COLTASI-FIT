/** One lift in a workout, and the plain calculations about it. No screen code here. */
import { isAssisted, score } from "@/lib/load";
import type { Candidate, LastTime } from "@/lib/data";
import { exerciseKey } from "@/lib/exercise-match";
import { GUIDES } from "@/lib/exercise-guides";
import type { SkipReason } from "@/lib/owed";
import type { SetEffort } from "@/lib/set-effort";
import type { NewLift } from "@/lib/offline/types";
import { uuid } from "@/lib/offline/outbox";
import { unit, w, type Units } from "@/lib/units";

export type SSet = { id: string; set_no: number; weight_kg: number | null; reps: number | null; done: boolean; effort?: SetEffort | null };
/** Coach's change for this lift next time (from the latest Coach read), shown as a tag and prefilled on set 1. */
export type CoachCall = { tone: "up" | "down"; text: string; kg: number | null };
export type SEx = {
  id: string; exerciseId: string; name: string; plan: string; subFor: string | null; last: LastTime | null; coach?: CoachCall | null; sets: SSet[];
  /** Skipped today, and why. Counts as handled for progress, logs nothing. */
  skipped: SkipReason | null;
  /** Old warm-up skill block (crow pose, now retired): reps are seconds held, no weight. Kept so past sessions still read right. */
  skill: boolean;
  /** Added to this workout (Want more?, the Coach, Add exercise, owed lifts): shown with an Added tag. */
  added?: boolean;
};

export const isDone = (e: SEx) => !!e.skipped || (e.sets.length > 0 && e.sets.every((s) => s.done));

/** The order with the lift you're starting on pulled in front of every lift still to do. */
export function startingWith(exs: SEx[], id: string): SEx[] {
  const pick = exs.find((e) => e.id === id);
  if (!pick || isDone(pick)) return exs;
  const rest = exs.filter((e) => e.id !== id);
  const at = rest.findIndex((e) => !isDone(e));
  return at < 0 ? exs : [...rest.slice(0, at), pick, ...rest.slice(at)];
}

/** A lift picked by name (Add exercise, swap, owed, Want more), with ids made on the phone. */
export function newLift(candidates: Candidate[], name: string, opts: { sets?: number; reps?: string | null; added?: boolean; oneOff?: boolean } = {}): NewLift {
  const c = candidates.find((x) => exerciseKey(x.name) === exerciseKey(name));
  const reps = (c?.last?.sets ?? []).map((z) => z.reps).filter((r): r is number => r != null);
  const lo = reps.length ? Math.min(...reps) : null, hi = reps.length ? Math.max(...reps) : null;
  const targetSets = opts.sets != null ? Math.min(6, Math.max(1, Math.round(opts.sets) || 3)) : Math.min(10, Math.max(3, reps.length));
  const repRange = opts.reps !== undefined ? (opts.reps || null) : lo == null ? "8–12" : lo === hi ? String(lo) : `${lo}–${hi}`;
  return {
    seId: uuid(), exerciseId: c?.id ?? null, name: c?.name ?? name.trim().replace(/\s+/g, " ").slice(0, 80),
    targetSets, repRange, added: !!opts.added, oneOff: !!opts.oneOff,
    setIds: Array.from({ length: targetSets }, () => uuid()), last: c?.last ?? null,
  };
}

/** Swap: lifts that work the same main muscles first. Add: lifts you've done before. Never ones already in the session. */
export function suggestions(mode: "swap" | "add", ex: SEx | null, exs: SEx[], candidates: Candidate[]): Candidate[] {
  const inSession = new Set(exs.map((e) => exerciseKey(e.name)));
  const pool = candidates.filter((c) => !inSession.has(exerciseKey(c.name)));
  const recent = (c: Candidate) => c.last?.date ?? "";
  if (mode === "swap" && ex) {
    const g = GUIDES[ex.subFor ?? ex.name] ?? GUIDES[ex.name];
    const main = new Set((g?.primary ?? []).map((m) => m.toLowerCase()));
    const all = new Set([...main, ...(g?.secondary ?? []).map((m) => m.toLowerCase())]);
    const score = (c: Candidate) => {
      const o = GUIDES[c.name];
      if (!o) return 0;
      return o.primary.reduce((s, m) => s + (main.has(m.toLowerCase()) ? 3 : all.has(m.toLowerCase()) ? 1 : 0), 0)
        + o.secondary.reduce((s, m) => s + (main.has(m.toLowerCase()) ? 1 : 0), 0);
    };
    const ranked = pool.map((c) => ({ c, s: score(c) })).filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s || (recent(b.c) > recent(a.c) ? 1 : -1)).map((x) => x.c);
    const fill = pool.filter((c) => !ranked.includes(c) && /Kettlebell|Farmer|Goblet|Turkish/.test(c.name));
    return [...ranked, ...fill].slice(0, 7);
  }
  const done = pool.filter((c) => c.last).sort((a, b) => (recent(b) > recent(a) ? 1 : -1));
  const rest = pool.filter((c) => !c.last && GUIDES[c.name]);
  return [...done, ...rest].slice(0, 8);
}

/** One plain line for a finished lift: its top set, not a row of numbers. Plus whether it beat last time's top set. */
export function summary(e: SEx, units: Units): { text: string; beat: boolean } {
  const done = e.sets.filter((s) => s.done);
  const n = `${done.length} ${done.length === 1 ? "set" : "sets"}`;
  if (e.skill) return { text: `${n} · best hold ${Math.max(0, ...done.map((s) => s.reps ?? 0))} s`, beat: false };
  const assisted = isAssisted(e.name);
  const loaded = done.filter((s) => (assisted ? s.weight_kg != null : (s.weight_kg ?? 0) > 0));
  if (!loaded.length) return { text: `${n} · best ${Math.max(0, ...done.map((s) => s.reps ?? 0))} reps`, beat: false };
  const top = loaded.reduce((a, s) => (score(s.weight_kg ?? 0, assisted) > score(a.weight_kg ?? 0, assisted) || ((s.weight_kg ?? 0) === (a.weight_kg ?? 0) && (s.reps ?? 0) > (a.reps ?? 0)) ? s : a));
  const lastTop = e.last?.top ?? null;
  const lastTopReps = lastTop != null ? Math.max(0, ...(e.last?.sets ?? []).filter((z) => z.weight_kg === lastTop).map((z) => z.reps ?? 0)) : 0;
  const beat = lastTop != null && (score(top.weight_kg ?? 0, assisted) > score(lastTop, assisted) + 0.01 || (Math.abs((top.weight_kg ?? 0) - lastTop) < 0.01 && (top.reps ?? 0) > lastTopReps));
  return { text: `${n} · top set ${w(top.weight_kg!, units)} ${unit(units)}${assisted ? " help" : ""} × ${top.reps ?? "?"}`, beat };
}

/** Kettlebell lifts, by name (they get no ramp-up). */
export const isBellLift = (name: string) => /kettlebell|\bkb\b|goblet|swing|turkish|farmer|snatch|windmill|halo/i.test(name);

/** Bodyweight lifts where only reps are logged: no weight box, nothing added. */
const REPS_ONLY = new Set(["Australian Pull-Ups", "Triceps Dips", "Push-Ups", "Scapular Pull-Ups", "TRX Rows", "Dead Hang"].map(exerciseKey));
export const isRepsOnly = (name: string) => REPS_ONLY.has(exerciseKey(name));

/** How a logged set compares with the same set last time: more weight wins, then more reps at the same weight. */
export function beat(kg: number | null, reps: number | null, last: { weight_kg: number | null; reps: number | null } | undefined, units: Units, assisted = false): string | null {
  if (!last || reps == null) return null;
  if (assisted) {
    if (kg == null || last.weight_kg == null) return null;
    if (kg < last.weight_kg - 0.01) return `${w(last.weight_kg - kg, units)} ${unit(units)} less help`;
    return Math.abs(kg - last.weight_kg) < 0.01 && last.reps != null && reps > last.reps ? `+${reps - last.reps} rep${reps - last.reps > 1 ? "s" : ""}` : null;
  }
  // 0 kg and no weight both mean bodyweight.
  const lk = last.weight_kg || null, lr = last.reps;
  kg = kg || null;
  if (kg != null && lk != null && kg > lk + 0.01) return `+${w(kg - lk, units)} ${unit(units)}`;
  const sameWeight = (kg == null && lk == null) || (kg != null && lk != null && Math.abs(kg - lk) < 0.01);
  if (sameWeight && lr != null && reps > lr) return `+${reps - lr} rep${reps - lr > 1 ? "s" : ""}`;
  return null;
}
