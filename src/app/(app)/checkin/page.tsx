import { getContext } from "@/lib/data";
import { addDays } from "@/lib/dates";
import { TIMING_LABEL, doseText, type CheckInRow, type StackItem } from "@/lib/mind";
import type { NightRow } from "@/lib/rows";
import { MorningCheck } from "./morning-check";

export default async function CheckinPage() {
  const { supabase, today } = await getContext();
  const [{ data: nights }, { data: rows }, { data: items }, { data: ticks }] = await Promise.all([
    supabase.from("sleep_logs").select("night_of, hours, wake_feeling, flags").gte("night_of", addDays(today, -8)).lt("night_of", today).order("night_of"),
    // The last ten check-ins, not the last ten days: the unasked scores carry over from the latest one.
    supabase.from("mind_checkins").select("day, mood, energy, anxiety, depression, appetite, sex_drive, breathwork, journaling, side_effects, notes, sick, pain_areas, body_note").lte("day", today).order("day", { ascending: false }).limit(10),
    supabase.from("stack_items").select("id, name, kind, dose, unit, timing, started_on, stopped_on").is("stopped_on", null).order("kind").order("created_at"),
    supabase.from("stack_ticks").select("item_id").eq("day", today),
  ]);
  const done = new Set(((ticks ?? []) as { item_id: string }[]).map((t) => t.item_id));
  const stack = ((items ?? []) as StackItem[]).map((i) => ({
    id: i.id, name: i.name, kind: i.kind, done: done.has(i.id), timing: i.timing,
    sub: [doseText(i), i.timing ? TIMING_LABEL[i.timing]?.toLowerCase() : null].filter(Boolean).join(" · "),
  }));
  return (
    <MorningCheck key={today} today={today} checks={(rows ?? []) as CheckInRow[]} stack={stack}
      nights={((nights ?? []) as NightRow[]).map((n) => ({ night_of: n.night_of, hours: Number(n.hours), wake_feeling: n.wake_feeling, flags: n.flags ?? [] }))} />
  );
}
