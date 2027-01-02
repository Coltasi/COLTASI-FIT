import { getContext } from "@/lib/data";
import { addDays } from "@/lib/dates";
import { stepStreak } from "@/lib/check-call";
import { habitsLeft } from "@/lib/habits";
import { EVENING_COLS, eveningDone, type EveningRow } from "@/lib/mind";
import { proteinHit } from "@/lib/rules";
import { getHabits } from "../../mind/habits/load";
import { EveningForDay } from "./evening-for-day";

/** Tonight's check-in, or yesterday's with ?day=yesterday. */
export default async function EveningPage({ searchParams }: { searchParams: Promise<{ day?: string }> }) {
  const { supabase, today, profile } = await getContext();
  const yesterday = addDays(today, -1);
  const past = (await searchParams).day === "yesterday";
  const day = past ? yesterday : today;
  const from = addDays(day, -6);
  const [{ data: steps }, { data: sessions }, { data: eves }, { data: food }, habits] = await Promise.all([
    supabase.from("step_logs").select("day, steps").gte("day", addDays(day, -60)).lte("day", day),
    supabase.from("sessions").select("session_date, title").eq("status", "done").gte("session_date", from).lte("session_date", day).order("started_at"),
    supabase.from("mind_evenings").select(EVENING_COLS).gte("day", from).lte("day", today),
    supabase.from("food_logs").select("protein_g").eq("day", day),
    getHabits(supabase, today),
  ]);
  const walked = new Map(((steps ?? []) as { day: string; steps: number | string }[]).map((s) => [s.day, Number(s.steps)]));
  const trained = new Map(((sessions ?? []) as { session_date: string; title: string }[]).map((s) => [s.session_date, s.title]));
  const rows = (eves ?? []) as EveningRow[];
  const grams = ((food ?? []) as { protein_g: number | string | null }[]).reduce((s, f) => s + Number(f.protein_g ?? 0), 0);
  const missed = !eveningDone(rows.find((e) => e.day === yesterday)) || habitsLeft(habits, yesterday) > 0;
  return (
    <EveningForDay key={day} past={past} missed={missed} habits={habits} streak={stepStreak(walked, day)}
      proteinHit={!!profile.protein_g && proteinHit(grams, profile.protein_g)}
      days={Array.from({ length: 7 }, (_, i) => addDays(from, i)).map((d) => ({ day: d, steps: walked.get(d) ?? null, trained: trained.get(d) ?? null, row: rows.find((e) => e.day === d) ?? null }))} />
  );
}
