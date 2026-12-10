import { NextResponse } from "next/server";
import { getContext } from "@/lib/data";
import { addDays } from "@/lib/dates";
import { EVENING_COLS } from "@/lib/mind";
import type { MeKit } from "@/lib/offline/me-state";

/** The phone's copy of check-ins, Mind, sleep, weigh-ins and steps. */
export async function GET() {
  const { supabase, today, units } = await getContext();
  const week = addDays(today, -7);
  const [checkins, evenings, items, ticks, sleep, weighs, scans, steps] = await Promise.all([
    supabase.from("mind_checkins").select("day, mood, energy, anxiety, depression, appetite, sex_drive, breathwork, journaling, side_effects, notes, sick, pain_areas, body_note").gte("day", addDays(today, -14)).order("day"),
    supabase.from("mind_evenings").select(EVENING_COLS).gt("day", week).lte("day", today),
    supabase.from("stack_items").select("id, name, kind, dose, unit, timing, started_on, stopped_on").order("kind").order("created_at"),
    supabase.from("stack_ticks").select("item_id, day").gte("day", week),
    supabase.from("sleep_logs").select("night_of, hours, wake_feeling, flags, note, source").gte("night_of", week),
    supabase.from("weigh_ins").select("measured_on, weight_kg").order("measured_on", { ascending: false }).limit(10),
    supabase.from("scans").select("scanned_on").gte("scanned_on", week).not("weight_kg", "is", null),
    supabase.from("step_logs").select("day, steps").gte("day", addDays(today, -399)).order("day"),
  ]);
  // Never hand the phone an empty copy because a query failed.
  if ([checkins, evenings, items, ticks, sleep, weighs, scans, steps].some((r) => r.error)) {
    return NextResponse.json({ error: "unavailable" }, { status: 503 });
  }
  const kit: MeKit = {
    savedOn: today,
    units,
    checkins: (checkins.data ?? []) as MeKit["checkins"],
    evenings: (evenings.data ?? []) as MeKit["evenings"],
    items: (items.data ?? []) as MeKit["items"],
    ticks: (ticks.data ?? []) as MeKit["ticks"],
    sleep: (sleep.data ?? []).map((s) => ({ ...s, hours: Number(s.hours), flags: s.flags ?? [] })) as MeKit["sleep"],
    weighIns: (weighs.data ?? []).map((w) => ({ day: w.measured_on, kg: Number(w.weight_kg) })),
    scanDays: (scans.data ?? []).map((s) => s.scanned_on),
    steps: (steps.data ?? []).map((s) => ({ day: s.day, steps: Number(s.steps) })),
  };
  return NextResponse.json(kit, { headers: { "cache-control": "no-store" } });
}
