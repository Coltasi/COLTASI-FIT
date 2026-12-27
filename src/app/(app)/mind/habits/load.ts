import { addDays } from "@/lib/dates";
import type { getContext } from "@/lib/data";
import type { Habit } from "./habits-section";

type Db = Awaited<ReturnType<typeof getContext>>["supabase"];

/** Habits with their answers for the last 62 days. A yes on a daily check-in counts; an answer on the habit itself wins. */
export async function getHabits(supabase: Db, today: string): Promise<Habit[]> {
  const since = addDays(today, -62);
  const [{ data: habitRows }, { data: logRows }, { data: checkRows }] = await Promise.all([
    supabase.from("habits").select("id, name, kind, source, line, created_on").order("position"),
    supabase.from("habit_logs").select("habit_id, day, done").gte("day", since),
    supabase.from("mind_checkins").select("day, breathwork, journaling").gte("day", since),
  ]);
  const checkIns = (checkRows ?? []) as { day: string; breathwork: boolean | null; journaling: boolean | null }[];
  return ((habitRows ?? []) as Omit<Habit, "done">[]).map((h) => {
    const { source } = h;
    const done: Record<string, boolean> = {};
    if (source) for (const c of checkIns) if (c[source]) done[c.day] = true;
    for (const l of (logRows ?? []) as { habit_id: string; day: string; done: boolean }[]) if (l.habit_id === h.id) done[l.day] = l.done;
    return { ...h, done };
  });
}
