import type { Supa } from "@/lib/data";
import { addDays } from "@/lib/dates";
import { dayTotals } from "@/lib/energy";
import { activeBreak, getBreaks } from "@/lib/breaks";
import { fetchAll } from "@/lib/fetch-all";
import { HabitsChart, type HabitDay, type HabitKey, type SleepStages } from "./habits-chart";

/**
 * Loads two years of sleep, steps and food (enough for 1Y and the year before it) for the Daily habits chart.
 * Everything stops at yesterday. Food days on a holiday break are judged against maintenance (TDEE).
 */
export async function HabitsTrend({ supabase, today, kcalTarget, tdee, proteinTarget, initialTab, only }: {
  supabase: Supa; today: string; kcalTarget: number | null; tdee: number | null; proteinTarget: number | null;
  initialTab?: HabitKey; only?: HabitKey;
}) {
  const last = addDays(today, -1);
  const from = addDays(last, -730);
  // The Steps page only needs steps, so skip the sleep and food loads there.
  const stepsOnly = only === "steps";
  const none = Promise.resolve({ data: [] as never[] });
  const [{ data: sleep }, { data: steps }, food, breaks, { data: gdays }] = await Promise.all([
    stepsOnly ? none : supabase.from("sleep_logs").select("night_of, hours").gte("night_of", from).lte("night_of", last).order("night_of"),
    supabase.from("step_logs").select("day, steps").gte("day", from).lte("day", last).order("day"),
    stepsOnly ? Promise.resolve([]) : fetchAll((a, b) => supabase.from("food_logs").select("day, kcal, protein_g").gte("day", from).lte("day", last).order("id").range(a, b)),
    stepsOnly ? Promise.resolve([]) : getBreaks(supabase),
    // Garmin's stages are filed under the morning you woke (day = night_of + 1).
    stepsOnly ? none : supabase.from("garmin_days").select("day, sleep_seconds, deep_seconds, rem_seconds, light_seconds, awake_seconds, sleep_score").gt("day", from).lte("day", addDays(last, 1)).not("deep_seconds", "is", null),
  ]);
  type G = { day: string; sleep_seconds: number | null; deep_seconds: number | null; rem_seconds: number | null; light_seconds: number | null; awake_seconds: number | null; sleep_score: number | null };
  const stages: SleepStages[] = ((gdays ?? []) as G[]).map((g) => {
    const deep = (g.deep_seconds ?? 0) / 3600, rem = (g.rem_seconds ?? 0) / 3600;
    // Older rows have no light time stored: it's whatever's left of total sleep.
    const light = g.light_seconds != null ? g.light_seconds / 3600 : Math.max(0, (g.sleep_seconds ?? 0) / 3600 - deep - rem);
    return { day: addDays(g.day, -1), deep, rem, light, awake: (g.awake_seconds ?? 0) / 3600, score: g.sleep_score };
  });
  const data: Record<HabitKey, HabitDay[]> = {
    sleep: ((sleep ?? []) as { night_of: string; hours: number | string | null }[]).filter((r) => r.hours != null).map((r) => ({ day: r.night_of, value: Number(r.hours) })),
    steps: ((steps ?? []) as { day: string; steps: number | string }[]).map((r) => ({ day: r.day, value: Number(r.steps) })),
    // A food day counts once it has a real day's eating logged (1,000 kcal or more), so a forgotten day isn't scored as a win.
    food: dayTotals(food as { day: string; kcal: number; protein_g: number }[])
      .filter((d) => d.kcal >= 1000)
      .map((d) => ({ day: d.day, value: d.kcal, protein: d.protein, target: activeBreak(breaks, d.day) && tdee ? tdee : kcalTarget })),
  };
  return <HabitsChart data={data} stages={stages} lastDay={last} kcalTarget={kcalTarget} proteinTarget={proteinTarget} initialTab={initialTab} only={only} />;
}
