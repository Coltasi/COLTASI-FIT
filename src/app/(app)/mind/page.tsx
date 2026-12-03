import Link from "next/link";
import { BackHeader } from "@/components/ui";
import { getContext } from "@/lib/data";
import { addDays, fmtLong } from "@/lib/dates";
import { TIMING_LABEL, doseText, needsSupport, lowDay, tone, type CheckInRow, type EveningRow, type ScaleKey, type StackItem } from "@/lib/mind";
import { EveningCard } from "./evening-card";
import { MindChart, type MindDay } from "./mind-chart";
import { StackTicks } from "./stack-ticks";
import { SupportCard } from "./support-card";

export default async function MindPage({ searchParams }: { searchParams: Promise<{ saved?: string; support?: string }> }) {
  const { supabase, today } = await getContext();
  const sp = await searchParams;
  const [{ data: rows }, { data: items }, { data: ticks }, { data: eves }] = await Promise.all([
    supabase.from("mind_checkins").select("day, mood, energy, anxiety, depression, appetite, sex_drive, breathwork, journaling, side_effects, notes").gte("day", addDays(today, -730)).order("day"),
    supabase.from("stack_items").select("id, name, kind, dose, unit, timing, started_on, stopped_on").is("stopped_on", null).order("kind").order("created_at"),
    supabase.from("stack_ticks").select("item_id").eq("day", today),
    supabase.from("mind_evenings").select("day, enjoyed, connected, spoke_up, stress").gt("day", addDays(today, -7)).lte("day", today),
  ]);
  const evenings = (eves ?? []) as EveningRow[];
  const eveningWeek = {
    logged: evenings.length,
    enjoyed: evenings.filter((e) => e.enjoyed).length,
    connected: evenings.filter((e) => e.connected).length,
    spoke_up: evenings.filter((e) => e.spoke_up).length,
    stressWell: evenings.filter((e) => e.stress === "well").length,
  };
  const checkIns = (rows ?? []) as CheckInRow[];
  const todays = checkIns.find((c) => c.day === today) ?? null;
  const last7 = checkIns.filter((c) => c.day > addDays(today, -7));
  const breath = last7.filter((c) => c.breathwork).length;
  const journal = last7.filter((c) => c.journaling).length;
  const done = new Set(((ticks ?? []) as { item_id: string }[]).map((t) => t.item_id));
  const stack = ((items ?? []) as StackItem[]).map((i) => ({
    id: i.id, name: i.name, kind: i.kind, done: done.has(i.id), timing: i.timing,
    sub: [doseText(i), i.timing ? TIMING_LABEL[i.timing]?.toLowerCase() : null].filter(Boolean).join(" · "),
  }));
  const support = sp.support === "1" || needsSupport(todays);
  const chart: MindDay[] = checkIns.map((c) => ({ day: c.day, mood: c.mood, energy: c.energy, anxiety: c.anxiety }));

  return (
    <main className="screen">
      <BackHeader href="/progress" label="Progress" eyebrow={fmtLong(today)} title="Mind" />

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
                  <p className="disp" style={{ fontSize: 28, color: t.fg }}>{v}</p>
                </div>
              );
            })}
          </div>
          {!support && lowDay(todays) ? <p style={{ fontSize: 16 }}>Rough one. Go easy on yourself today: a lighter session still counts.</p> : null}
          <Link prefetch={false} href="/mind/checkin" className="btn2" style={{ width: "100%" }}>Edit today&apos;s check-in</Link>
        </section>
      ) : (
        <section className="feature" aria-label="Today's check-in">
          <p className="eyebrow">Today&apos;s check-in</p>
          <p className="feature-title">How are you doing today?</p>
          <p className="cap">Takes about a minute. Sleep comes from your sleep log, so no need to repeat it.</p>
          <Link prefetch={false} href="/mind/checkin" className="btn">Start check-in</Link>
        </section>
      )}

      <EveningCard day={today} row={evenings.find((e) => e.day === today) ?? null} week={eveningWeek} />

      <section className="card" style={{ padding: 16, display: "grid", gap: 6 }} aria-label="Today's stack">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <p className="sec">Today&apos;s stack</p>
          <Link prefetch={false} href="/mind/stack" className="pill">{stack.length ? "Edit" : "Add"}</Link>
        </div>
        {stack.length ? <StackTicks items={stack} day={today} /> : <p className="cap" style={{ paddingTop: 4 }}>Add the meds and supplements you take, and tick them off each day.</p>}
      </section>

      <MindChart data={chart} today={today} />

      {checkIns.length ? (
        <div className="tiles">
          <div className="tile"><span className="lab">Breathwork</span><span className="big">{breath} / 7</span><span className={`tag ${breath >= 4 ? "jade" : "crimson"}`} style={{ alignSelf: "start", marginTop: 6 }}>{breath >= 4 ? "On track" : "Off track"}</span></div>
          <div className="tile"><span className="lab">Journaling</span><span className="big">{journal} / 7</span><span className={`tag ${journal >= 4 ? "jade" : "crimson"}`} style={{ alignSelf: "start", marginTop: 6 }}>{journal >= 4 ? "On track" : "Off track"}</span></div>
        </div>
      ) : null}

      {checkIns.length ? <Link prefetch={false} href="/mind/history" className="ghost">History</Link> : null}
    </main>
  );
}
