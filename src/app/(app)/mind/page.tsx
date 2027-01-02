import Link from "next/link";
import { BackHeader } from "@/components/ui";
import { getContext } from "@/lib/data";
import { addDays, fmtLong } from "@/lib/dates";
import { needsSupport, lowDay, tone, EVENING_COLS, type CheckInRow, type EveningRow, type ScaleKey, type StackItem, toFive } from "@/lib/mind";
import { EveningSummary } from "./evening-card";
import { MindChart, type MindDay } from "./mind-chart";
import { HabitsSection } from "./habits/habits-section";
import { getHabits } from "./habits/load";
import { StackSection } from "./stack-section";
import { SupportCard } from "./support-card";

export default async function MindPage({ searchParams }: { searchParams: Promise<{ saved?: string; support?: string }> }) {
  const { supabase, today } = await getContext();
  const sp = await searchParams;
  const [{ data: rows }, { data: items }, { data: ticks }, { data: eves }, habits] = await Promise.all([
    supabase.from("mind_checkins").select("day, mood, energy, anxiety, depression, appetite, sex_drive, breathwork, journaling, side_effects, notes").gte("day", addDays(today, -730)).order("day"),
    supabase.from("stack_items").select("id, name, kind, dose, unit, timing, started_on, stopped_on").order("kind").order("created_at"),
    supabase.from("stack_ticks").select("item_id, day").gte("day", addDays(today, -1)).lte("day", today),
    supabase.from("mind_evenings").select(EVENING_COLS).gt("day", addDays(today, -7)).lte("day", today),
    getHabits(supabase, today),
  ]);
  const evenings = (eves ?? []) as EveningRow[];
  const checkIns = (rows ?? []) as CheckInRow[];
  const todays = checkIns.find((c) => c.day === today) ?? null;
  const support = sp.support === "1" || needsSupport(todays);
  const chart: MindDay[] = checkIns.map((c) => ({ day: c.day, mood: c.mood, energy: c.energy, anxiety: c.anxiety }));

  return (
    <main className="screen">
      <BackHeader toTab href="/progress" label="Progress" eyebrow={fmtLong(today)} title="Mind" />

      {support ? <SupportCard /> : null}

      {todays ? (
        <section className="feature" aria-label="Today's check-in">
          <p className="eyebrow">Today&apos;s check-in</p>
          <p className="feature-title">{sp.saved === "1" ? "Checked in. Nice one." : "You've checked in today"}</p>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0,1fr))", gap: 8 }}>
            {([["Mood", "mood", todays.mood], ["Energy", "energy", todays.energy], ["Anxiety", "anxiety", todays.anxiety]] as [string, ScaleKey, number][]).map(([l, k, v]) => {
              const t = tone(k, v);
              return (
                <div key={l} style={{ background: t.bg, borderRadius: 12, padding: "10px 12px" }}>
                  <p style={{ fontSize: 15, fontWeight: 700, color: t.fg }}>{l}</p>
                  <p className="disp" style={{ fontSize: 28, color: t.fg }}>{toFive(v)}</p>
                </div>
              );
            })}
          </div>
          {!support && lowDay(todays) ? <p style={{ fontSize: 16 }}>Rough one. Go easy on yourself today: a lighter session still counts.</p> : null}
          <Link prefetch={false} href="/checkin" className="btn2" style={{ width: "100%" }}>Edit today&apos;s check-in</Link>
          <Link prefetch={false} href="/mind/checkin" className="btn2" style={{ width: "100%" }}>Side effects and private notes</Link>
        </section>
      ) : (
        <section className="feature" aria-label="Today's check-in">
          <p className="eyebrow">Today&apos;s check-in</p>
          <p className="feature-title">How are you doing today?</p>
          <p className="cap">Takes about a minute. Your sleep hours come from Garmin.</p>
          <Link prefetch={false} href="/checkin" className="btn">Start check-in</Link>
        </section>
      )}

      <EveningSummary day={today} rows={evenings} habits={habits}
        action={(label, done) => <Link prefetch={false} href="/checkin/evening" className={done ? "ghost" : "btn"}>{label}</Link>} />

      {habits.length ? <HabitsSection habits={habits} today={today} /> : null}

      <StackSection day={today} items={(items ?? []) as StackItem[]} ticks={(ticks ?? []) as { item_id: string; day: string }[]}
        edit={<Link prefetch={false} href="/mind/stack" className="pill">{(items ?? []).some((i) => !i.stopped_on) ? "Edit" : "Add"}</Link>} />

      <MindChart data={chart} today={today} />

      {checkIns.length ? <Link prefetch={false} href="/mind/history" className="ghost">History</Link> : null}
    </main>
  );
}
