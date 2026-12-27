import type { SEx } from "@/app/(app)/train/session/[id]/lift";
import type { LiveProps, NewLift, Op, Snapshot } from "./types";

/** A lift the phone just added, as the workout screen shows it. */
export function liftView(l: NewLift): SEx {
  return {
    id: l.seId,
    exerciseId: l.exerciseId ?? "",
    name: l.name,
    plan: `${l.targetSets} × ${l.repRange ?? "?"}`,
    subFor: null,
    skipped: null,
    skill: false,
    added: !!l.added || !!l.oneOff,
    last: l.last ?? null,
    coach: null,
    sets: l.setIds.map((id, k) => ({ id, set_no: k + 1, weight_kg: null, reps: null, done: false, effort: null })),
  };
}

function withOrder(list: SEx[], order: string[]): SEx[] {
  const byId = new Map(list.map((e) => [e.id, e]));
  const out: SEx[] = [];
  for (const id of order) { const e = byId.get(id); if (e) { out.push(e); byId.delete(id); } }
  return [...out, ...byId.values()];
}

const mapSet = (p: LiveProps, setId: string, f: (s: SEx["sets"][number]) => SEx["sets"][number]): LiveProps => ({
  ...p,
  exercises: p.exercises.map((e) => (e.sets.some((z) => z.id === setId) ? { ...e, sets: e.sets.map((z) => (z.id === setId ? f(z) : z)) } : e)),
});

/**
 * Applies one change to a saved workout. The same change is sent to the server, so after a sync the
 * server's copy and this one agree. Returns null when the workout is gone (discarded).
 */
export function applyOp(snap: Snapshot, op: Op): Snapshot | null {
  const p = snap.props;
  const next = (props: LiveProps, extra: Partial<Snapshot> = {}): Snapshot => ({ ...snap, ...extra, props, savedAt: Date.now() });
  switch (op.a) {
    case "set":
      return next(mapSet(p, op.setId, (z) => ({ ...z, weight_kg: op.kg, reps: op.reps, done: op.done, effort: op.done ? z.effort ?? null : null })));
    case "effort":
      return next(mapSet(p, op.setId, (z) => ({ ...z, effort: op.effort })));
    case "addSet":
      return next({
        ...p,
        exercises: p.exercises.map((e) => (e.id !== op.seId || e.sets.some((z) => z.id === op.setId) ? e
          : { ...e, sets: [...e.sets, { id: op.setId, set_no: op.setNo, weight_kg: null, reps: null, done: false, effort: null }] })),
      });
    case "delSet":
      return next({ ...p, exercises: p.exercises.map((e) => (e.id !== op.seId ? e : { ...e, sets: e.sets.filter((z) => z.id !== op.setId) })) });
    case "skip":
      return next({ ...p, exercises: p.exercises.map((e) => (e.id === op.seId ? { ...e, skipped: op.reason } : e)) });
    case "extra":
      return next({ ...p, session: { ...p.session, [op.field]: op.value } });
    case "warmup":
      return next({ ...p, session: { ...p.session, warmup: op.warmup } });
    case "warmupMin":
      return next({ ...p, session: { ...p.session, warmup_min: op.min } });
    case "order":
      return next({ ...p, exercises: withOrder(p.exercises, op.order) });
    case "lifts": {
      const have = new Set(p.exercises.map((e) => e.id));
      const added = op.lifts.filter((l) => !have.has(l.seId)).map(liftView);
      const kept = p.exercises.filter((e) => e.id !== op.replace);
      return next({
        ...p,
        exercises: withOrder([...kept, ...added], op.order),
        owed: op.owedId ? p.owed.filter((o) => o.id !== op.owedId) : p.owed,
      });
    }
    case "finisher": {
      const moves = op.finisher?.moves ?? [];
      return next({ ...p, session: { ...p.session, finisher: !!op.finisher, finisher_moves: moves, finisher_done: moves.some((m) => m.done) } });
    }
    case "dropOwed":
      return next({ ...p, owed: p.owed.filter((o) => o.id !== op.owedId) });
    case "finish":
      return next({ ...p, checkIn: { feel: op.feel, pains: op.pains, notes: op.notes, effort: op.effort } }, { finished: true });
    case "discard":
      return null;
    case "restart":
      return next({
        ...p,
        session: { ...p.session, warmup_done: false, stretch_done: false, finisher_done: false, cooldown_done: false, finisher_moves: (p.session.finisher_moves ?? []).map((m) => ({ ...m, done: false })) },
        exercises: p.exercises.map((e) => ({ ...e, skipped: null, sets: e.sets.map((z) => ({ ...z, weight_kg: null, reps: null, done: false, effort: null })) })),
      });
    default:
      return snap;
  }
}
