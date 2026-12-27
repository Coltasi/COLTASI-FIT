import type { Supa } from "./data";
import { fetchAll } from "./fetch-all";
import { addDays, weekStartOf } from "./dates";
import { scoreSummary } from "./score";

/** Everything the score needs: the last five weeks, paged so nothing is silently cut off. */
export async function getScore(supabase: Supa, today: string, targets: { kcal: number | null; protein: number | null }) {
  const from = addDays(weekStartOf(today), -28);
  type Row = Record<string, unknown>;
  const all = (table: string, cols: string, dateCol: string) =>
    fetchAll<Row>((a, b) => supabase.from(table).select(cols).gte(dateCol, from).lt(dateCol, today).order(dateCol).order("id").range(a, b) as never);
  const [sessions, sets, sleep, food, steps, { data: sick }, { data: breaks }] = await Promise.all([
    fetchAll<Row>((a, b) => supabase.from("sessions").select("session_date").eq("status", "done").gte("session_date", from).lt("session_date", today).order("id").range(a, b) as never),
    fetchAll<Row>((a, b) => supabase.from("session_sets").select("session_exercises!inner(sessions!inner(session_date))").eq("done", true).in("effort", ["hard", "failed"])
      .gte("session_exercises.sessions.session_date", from).lt("session_exercises.sessions.session_date", today).order("id").range(a, b) as never),
    all("sleep_logs", "night_of, hours", "night_of"),
    all("food_logs", "day, kcal, protein_g", "day"),
    all("step_logs", "day, steps", "day"),
    supabase.from("skipped_days").select("day").eq("reason", "sick").gte("day", from),
    supabase.from("breaks").select("start_date, end_date, workouts_per_week").gte("end_date", from),
  ]);
  return scoreSummary({
    sessions: sessions.map((r) => String(r.session_date)),
    hardSets: sets.map((r) => (r as unknown as { session_exercises: { sessions: { session_date: string } } }).session_exercises.sessions.session_date),
    sleep: sleep.map((r) => ({ day: String(r.night_of), hours: Number(r.hours) })),
    food: food.map((r) => ({ day: String(r.day), kcal: Number(r.kcal), protein: Number(r.protein_g ?? 0) })),
    steps: steps.map((r) => ({ day: String(r.day), steps: Number(r.steps) })),
    sickDays: ((sick ?? []) as { day: string }[]).map((r) => r.day),
    breaks: (breaks ?? []) as { start_date: string; end_date: string; workouts_per_week: number }[],
    kcalTarget: targets.kcal ?? 2500,
    proteinTarget: targets.protein ?? 180,
  }, today);
}
