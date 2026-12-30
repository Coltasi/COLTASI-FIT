import { isAssisted, topKg } from "@/lib/load";
import type { Supa } from "@/lib/data";
import { getExerciseRows } from "@/lib/exercise-rows";
import { fetchAll } from "@/lib/fetch-all";
import { groupExercises } from "@/lib/exercise-match";
import { getBreaks, isHolidayWorkout } from "@/lib/breaks";
import type { HistoryRow } from "@/lib/rows";

export type LiftSession = { date: string; top: number | null; sets: { weight_kg: number | null; reps: number | null }[]; /** Done in a holiday workout, with a travel bell. */ holiday: boolean };
export type ExHistory = { exercise_id: string; name: string; sessions: LiftSession[] };

/** The sessions progress is judged on: gym ones, unless the lift has only ever been done on holiday. */
export function gymSessions(all: LiftSession[]): LiftSession[] {
  const gym = all.filter((s) => !s.holiday);
  return gym.length ? gym : all;
}

/** Every finished-session performance, grouped by exercise (spellings of the same lift merged), oldest first. */
export async function getLiftHistory(supabase: Supa, exerciseId?: string): Promise<ExHistory[]> {
  const [exRows, breaks] = await Promise.all([getExerciseRows(supabase), getBreaks(supabase)]);
  const { keyById, byKey } = groupExercises(exRows);
  const keyOf = (id: string) => keyById.get(id) ?? id;
  const ids = exerciseId ? byKey.get(keyOf(exerciseId))?.ids ?? [exerciseId] : null;
  const data = await fetchAll((a, b) => {
    let q = supabase
      .from("session_exercises")
      .select("id, exercise_id, exercises(name), sessions!inner(session_date, status, started_at, kind), session_sets(set_no, weight_kg, reps, done)")
      .eq("sessions.status", "done");
    if (ids) q = q.in("exercise_id", ids);
    return q.order("id").range(a, b).overrideTypes<HistoryRow[], { merge: false }>();
  });
  const map = new Map<string, ExHistory>();
  for (const r of [...data].sort((a, b) => (a.sessions.started_at < b.sessions.started_at ? -1 : 1))) {
    const sets = (r.session_sets ?? []).filter((s) => s.done).sort((a, b) => a.set_no - b.set_no)
      .map((s) => ({ weight_kg: s.weight_kg == null ? null : Number(s.weight_kg), reps: s.reps }));
    if (!sets.length) continue;
    const k = keyOf(r.exercise_id);
    const rep = byKey.get(k)?.rep;
    if (!map.has(k)) map.set(k, { exercise_id: exerciseId ?? rep?.id ?? r.exercise_id, name: rep?.name ?? r.exercises?.name ?? "", sessions: [] });
    map.get(k)!.sessions.push({ date: r.sessions.session_date, top: topKg(sets.map((s) => s.weight_kg), isAssisted(map.get(k)!.name)), sets, holiday: isHolidayWorkout(r.sessions.kind, r.sessions.session_date, breaks) });
  }
  return [...map.values()];
}
