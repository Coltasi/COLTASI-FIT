import { cache } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ExerciseRow } from "@/lib/exercise-match";

/** The shared exercise list, fetched once per request however many helpers need it. Safe to import anywhere. */
export const getExerciseRows = cache(async (supabase: SupabaseClient): Promise<ExerciseRow[]> => {
  const { data } = await supabase.from("exercises").select("id, name, created_by, created_at").order("name");
  return (data ?? []) as ExerciseRow[];
});
