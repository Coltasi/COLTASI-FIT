import Link from "next/link";
import { IconX } from "@/components/icons";
import { getContext } from "@/lib/data";
import { addDays } from "@/lib/dates";
import { TIMING_LABEL, doseText, type CheckInRow, type StackItem } from "@/lib/mind";
import { MorningForm } from "./morning-form";

export default async function CheckinPage() {
  const { supabase, today } = await getContext();
  const night = addDays(today, -1);
  const [{ data: sleep }, { data: rows }, { data: items }, { data: ticks }, { data: wi }] = await Promise.all([
    supabase.from("sleep_logs").select("hours, wake_feeling, flags").eq("night_of", night).maybeSingle(),
    supabase.from("mind_checkins").select("day, mood, energy, anxiety, depression, appetite, sex_drive, breathwork, journaling, side_effects, notes, sick, pain_areas, body_note").order("day", { ascending: false }).limit(2),
    supabase.from("stack_items").select("id, name, kind, dose, unit, timing, started_on, stopped_on").is("stopped_on", null).order("kind").order("created_at"),
    supabase.from("stack_ticks").select("item_id").eq("day", today),
    supabase.from("weigh_ins").select("measured_on, weight_kg").order("measured_on", { ascending: false }).limit(1),
  ]);
  const checks = (rows ?? []) as CheckInRow[];
  const todays = checks.find((c) => c.day === today) ?? null;
  const last = todays ?? checks[0] ?? null;
  const done = new Set(((ticks ?? []) as { item_id: string }[]).map((t) => t.item_id));
  const stack = ((items ?? []) as StackItem[]).map((i) => ({
    id: i.id, name: i.name, kind: i.kind, done: done.has(i.id), timing: i.timing,
    sub: [doseText(i), i.timing ? TIMING_LABEL[i.timing]?.toLowerCase() : null].filter(Boolean).join(" · "),
  }));
  const dow = new Date(today + "T12:00:00Z").getUTCDay();
  const lastWi = wi?.[0] as { measured_on: string; weight_kg: number } | undefined;
  const dateLabel = `${new Date(today + "T12:00:00Z").toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" })} ${today.slice(5, 7)}-${today.slice(8, 10)}-${today.slice(0, 4)}`;

  return (
    <main className="screen no-tabs" style={{ gap: 16 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
        <div>
          <p className="cap" style={{ fontWeight: 600 }}>{dateLabel}</p>
          <h1 className="ptitle">Morning check-in</h1>
        </div>
        <Link prefetch={false} href="/" className="iconbtn" aria-label="Close"><IconX size={18} /></Link>
      </div>
      <MorningForm
        night={night}
        today={today}
        sleep={sleep ? { hours: Number(sleep.hours), wake_feeling: sleep.wake_feeling, flags: sleep.flags ?? [] } : null}
        mind={todays}
        last={last}
        stack={stack}
        weighDay={dow === 1 || dow === 3 || dow === 5}
        weighedToday={lastWi?.measured_on === today ? Number(lastWi.weight_kg) : null}
        lastKg={lastWi ? Number(lastWi.weight_kg) : null}
      />
    </main>
  );
}
