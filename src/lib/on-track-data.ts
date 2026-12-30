import type { Profile, Supa } from "@/lib/data";
import { activeBreak, getBreaks } from "@/lib/breaks";
import { focusOf, onTrackFrom, type Focus, type Goal, type HabitRow, type OnTrack, type ScanRow } from "@/lib/on-track";
import type { Score } from "@/lib/score";
import { getScore } from "@/lib/score-data";

type P = Pick<Profile, "phase" | "goal_body_fat_pct" | "target_rate_kg_week">;
const goalOf = (p: P): Goal => ({
  phase: p.phase, goalPct: p.goal_body_fat_pct == null ? null : Number(p.goal_body_fat_pct),
  targetRate: p.target_rate_kg_week == null ? null : Number(p.target_rate_kg_week),
});

export async function getOnTrack(supabase: Supa, today: string, p: P): Promise<OnTrack | null> {
  const { data } = await supabase.from("scans").select("scanned_on, weight_kg, body_fat_pct, fat_mass_kg, muscle_mass_kg")
    .lte("scanned_on", today).not("weight_kg", "is", null).not("body_fat_pct", "is", null).order("scanned_on", { ascending: false }).limit(30);
  return onTrackFrom((data ?? []) as ScanRow[], today, goalOf(p));
}

export type CoachCall = { track: OnTrack | null; rows: HabitRow[]; score: Score; focus: Focus | null };

/** What the Coach has decided today. Progress, Food, Coach reads and Ask Coach all quote this instead of working out their own advice. */
export async function getCoachCall(supabase: Supa, today: string, p: P & Pick<Profile, "target_kcal" | "protein_g">): Promise<CoachCall> {
  const [track, score, breaks, { data: mind }, { data: trained }] = await Promise.all([
    getOnTrack(supabase, today, p),
    getScore(supabase, today, { kcal: p.target_kcal ?? null, protein: p.protein_g ?? null }),
    getBreaks(supabase),
    supabase.from("mind_checkins").select("sick").eq("day", today).maybeSingle(),
    supabase.from("sessions").select("id").eq("status", "done").eq("session_date", today).limit(1),
  ]);
  const sick = !!(mind as { sick: boolean | null } | null)?.sick;
  return { track, rows: score.rows, score: score.now, focus: score.now.hasData || sick ? focusOf(score.rows, track, { onBreak: activeBreak(breaks, today) != null, sick, trainedToday: !!trained?.length }) : null };
}
