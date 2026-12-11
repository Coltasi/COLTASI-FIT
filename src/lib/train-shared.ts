import type { createClient } from "@/lib/supabase/server";
import { mergedInto } from "@/lib/library";
import { exerciseKey, groupExercises, type ExerciseRow } from "@/lib/exercise-match";

type Supa = Awaited<ReturnType<typeof createClient>>;
export type PlanLiftIn = { exercise_id: string; target_sets: number; rep_range: string | null; sub_for?: string | null; added?: boolean };

/** Shared by the train actions and the offline sync. */
export async function findOrCreateExercise(supabase: Supa, userId: string, name: string) {
  const clean = name.trim().replace(/\s+/g, " ");
  // Same lift under another spelling ("KB swings" = "Kettlebell Swing") reuses that exercise, so history stays in one place.
  const { data: all } = await supabase.from("exercises").select("id, name, created_by, created_at");
  const { byKey } = groupExercises((all ?? []) as ExerciseRow[]);
  const merged = mergedInto(clean);
  const hit = (merged ? byKey.get(exerciseKey(merged)) : undefined) ?? byKey.get(exerciseKey(clean));
  if (hit) return hit.rep.id;
  const { data, error } = await supabase.from("exercises").insert({ name: clean, created_by: userId }).select("id").single();
  if (error || !data) throw new Error(error?.message ?? "Could not add that exercise.");
  return data.id as string;
}

/**
 * Stores `lifts` as the plan override for a day. When the list matches the template
 * (same lifts, order and set counts, no swaps), the override is cleared instead.
 */
export async function savePlanOverride(supabase: Supa, userId: string, dayId: string, lifts: PlanLiftIn[]) {
  const { data: tpl } = await supabase.from("program_exercises").select("exercise_id, target_sets").eq("day_id", dayId).order("position");
  const t = (tpl ?? []) as { exercise_id: string; target_sets: number }[];
  const same = lifts.length === t.length && lifts.every((l, i) => l.exercise_id === t[i].exercise_id && l.target_sets === t[i].target_sets && !l.sub_for && !l.added);
  const { error: delErr } = await supabase.from("plan_overrides").delete().eq("day_id", dayId).eq("user_id", userId);
  if (delErr) throw new Error(delErr.message);
  if (same || !lifts.length) return;
  const { error } = await supabase.from("plan_overrides").insert(lifts.map((l, i) => ({
    day_id: dayId, position: i + 1, exercise_id: l.exercise_id, target_sets: l.target_sets, rep_range: l.rep_range,
    sub_for: l.sub_for ?? null, added: !!l.added,
  })));
  if (error) throw new Error(error.message);
}
