import Link from "next/link";
import { PageHeader } from "@/components/ui";
import { IconChevron } from "@/components/icons";
import { getContext, getProgram } from "@/lib/data";
import { addDays, weekStartOf } from "@/lib/dates";
import { signed, unit, w } from "@/lib/units";
import { onPace, trendRate } from "@/lib/coach";
import { dayTotals } from "@/lib/energy";
import { headline } from "@/lib/points";
import { liftChange } from "@/components/coach-plan";
import type { LiftSignal } from "@/lib/coach-signals";
import { AskBox } from "../coach/ask-box";
import { CoachReadVisual, type DayVal, type LiftTile } from "./coach-read-visual";

const GOOD = "var(--jade)", BAD = "var(--crimson)";

/** Progress is where the Coach lives: the week as one line and five small pictures, then plain rows for each area. */
export default async function ProgressPage() {
  const { supabase, today, units, profile } = await getContext();
  const wk = weekStartOf(today);
  const days = Array.from({ length: 7 }, (_, i) => addDays(wk, i));
  const [{ data: wi }, { data: sc }, { count: weekDone }, program, { data: food }, { data: moods }, { data: sleeps }, { data: reads }, { data: stepRows }] = await Promise.all([
    supabase.from("weigh_ins").select("measured_on, weight_kg").gte("measured_on", addDays(today, -60)).order("measured_on"),
    supabase.from("scans").select("scanned_on, weight_kg").gte("scanned_on", addDays(today, -60)).order("scanned_on"),
    supabase.from("sessions").select("id", { count: "exact", head: true }).eq("status", "done").gte("session_date", wk),
    getProgram(supabase),
    supabase.from("food_logs").select("day, kcal, protein_g").gte("day", wk).lt("day", today),
    supabase.from("mind_checkins").select("day, mood, sick").gte("day", wk),
    supabase.from("sleep_logs").select("night_of, hours").gte("night_of", addDays(wk, -1)),
    supabase.from("coach_reads").select("kind, headline, signals, created_at").order("created_at", { ascending: false }).limit(10),
    supabase.from("step_logs").select("day, steps").gte("day", wk).lt("day", today),
  ]);

  // Weight: last ~8 weeks of weigh-ins and scans, rate against the target.
  const pts = [
    ...((wi ?? []) as { measured_on: string; weight_kg: number | string }[]).map((r) => ({ measured_on: r.measured_on, weight_kg: Number(r.weight_kg) })),
    ...((sc ?? []) as { scanned_on: string; weight_kg: number | string | null }[]).filter((r) => r.weight_kg != null).map((r) => ({ measured_on: r.scanned_on, weight_kg: Number(r.weight_kg) })),
  ].sort((a, b) => (a.measured_on < b.measured_on ? -1 : 1));
  const latestKg = pts.at(-1)?.weight_kg ?? null;
  const target = profile.target_rate_kg_week == null ? null : Number(profile.target_rate_kg_week);
  const rate = trendRate(pts, today);
  const paced = onPace(rate, target);
  const conv = (kg: number) => (units === "imperial" ? kg * 2.20462 : kg);

  // The Coach: latest read for the punch line, latest workout read for the lifts and the next move.
  type ReadRow = { kind: string; headline: string; signals: { punch?: string | null; lifts?: LiftSignal[] } | null; created_at: string };
  const rs = (reads ?? []) as ReadRow[];
  const latest = rs[0];
  const lastSession = rs.find((r) => r.kind === "session" && Array.isArray(r.signals?.lifts));
  const liftSigs = (lastSession?.signals?.lifts ?? []) as LiftSignal[];
  const punch = latest?.signals?.punch ?? (latest ? (headline(latest.headline).head ?? latest.headline).split(/(?<=[.!?])\s/)[0] : "Log a workout and the Coach will check in.");
  const tiles: LiftTile[] = liftSigs.map((l) => (l.call === "up" ? "up" : l.call === "back_off" ? "down" : "hold"));
  const nextLift = liftSigs.map((l) => ({ l, c: liftChange(l, units) })).find((x) => x.c);

  // This week, Sunday to Saturday. Sleep is filed under the night before (night_of = day - 1).
  const sleepBy = new Map(((sleeps ?? []) as { night_of: string; hours: number | string | null }[]).map((r) => [addDays(r.night_of, 1), r.hours == null ? null : Number(r.hours)]));
  const moodBy = new Map(((moods ?? []) as { day: string; mood: number | null }[]).map((r) => [r.day, r.mood]));
  // Steps leave today out: the count is still growing.
  const stepsBy = new Map(((stepRows ?? []) as { day: string; steps: number | string }[]).map((r) => [r.day, Number(r.steps)]));
  const stepSeries: DayVal[] = days.map((d) => ({ d, v: d >= today ? null : stepsBy.get(d) ?? null, future: d >= today }));
  const series = (m: Map<string, number | null>): DayVal[] => days.map((d) => ({ d, v: d > today ? null : m.get(d) ?? null, future: d > today }));

  // Rows.
  const splitDays = program.filter((d) => d.program === "split").length || 4;
  const dow = new Date(today + "T12:00:00Z").getUTCDay();
  // Days marked sick in the morning check-in don't count against the week.
  const sickDays = ((moods ?? []) as { day: string; sick: boolean | null }[]).filter((r) => r.sick && r.day <= today).length;
  const expected = Math.max(0, Math.floor((splitDays * dow) / 7) - sickDays);
  const done = weekDone ?? 0;
  const tK = profile.target_kcal ?? null;
  const full = dayTotals((food ?? []) as { day: string; kcal: number; protein_g: number }[]).filter((d) => d.kcal >= 1000);

  return (
    <main className="screen" style={{ gap: 22 }}>
      <PageHeader gear title="Progress" />

      <CoachReadVisual
        punch={punch}
        weight={rate != null || pts.length > 1 ? { pts: pts.slice(-12).map((p) => conv(p.weight_kg)), label: latestKg != null ? `${w(latestKg, units)} ${unit(units)}` : rate != null ? `${signed(conv(rate))}/wk` : "–", good: paced } : null}
        lifts={tiles}
        workouts={{ done, of: splitDays, good: done >= expected }}
        sleep={series(sleepBy)} steps={stepSeries} mood={series(moodBy)}
        food={tK != null ? { hit: full.filter((d) => d.kcal <= tK).length, of: full.length } : null}
        next={nextLift ? { text: `${nextLift.l.name} ${nextLift.c!.short}` } : null}
      />

      <section aria-label="Ask Coach" style={{ display: "grid", gap: 10 }}>
        <h2 className="lab">Ask Coach</h2>
        <AskBox />
      </section>

      <div className="prows">
        <Row href="/coach" title="Coach reads" sub="Every read, with the why behind each change" />
      </div>
    </main>
  );
}

function Row({ href, title, sub, value, ok }: { href: string; title: string; sub: string; value?: string; ok?: boolean | null }) {
  return (
    <Link prefetch={false} href={href as never} className="prow">
      <span aria-hidden style={{ width: 11, height: 11, borderRadius: "50%", flexShrink: 0, background: ok == null ? "var(--line-strong)" : ok ? GOOD : BAD }} />
      <span style={{ minWidth: 0 }}><span className="t">{title}</span><span className="s">{sub}</span></span>
      {value ? <span className="v">{value}</span> : <span className="v" />}
      <IconChevron className="chev" />
    </Link>
  );
}

