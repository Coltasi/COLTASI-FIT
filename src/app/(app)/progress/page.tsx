import Link from "next/link";
import { PageHeader } from "@/components/ui";
import { IconChevron } from "@/components/icons";
import { getContext, getProgram } from "@/lib/data";
import { getActiveBreak } from "@/lib/breaks";
import { addDays, writeDates } from "@/lib/dates";
import { dayTotals } from "@/lib/energy";
import { headline } from "@/lib/points";
import { liftChange } from "@/components/coach-plan";
import type { LiftSignal } from "@/lib/coach-signals";
import { AskBox } from "../coach/ask-box";
import { analyzePlate, type PlateRow } from "@/lib/plate";
import { CoachReadVisual, type DayVal, type LiftTile } from "./coach-read-visual";

const GOOD = "var(--jade)", BAD = "var(--crimson)";

/** Progress is where the Coach lives: the week as one line and five small pictures, then plain rows for each area. */
export default async function ProgressPage() {
  const { supabase, today, units, profile } = await getContext();
  // A rolling last 7 days (today included), so the card is never empty on a Sunday.
  const wk = addDays(today, -6);
  const days = Array.from({ length: 7 }, (_, i) => addDays(wk, i));
  const [{ count: weekDone }, program, { data: food }, { data: moods }, { data: sleeps }, { data: reads }, { data: stepRows }, { data: bodyScans }, { data: plateRows }, { data: weighs }, brk] = await Promise.all([
    supabase.from("sessions").select("id", { count: "exact", head: true }).eq("status", "done").gte("session_date", wk),
    getProgram(supabase),
    supabase.from("food_logs").select("day, kcal, protein_g").gte("day", wk).lt("day", today),
    supabase.from("mind_checkins").select("day, mood, sick").gte("day", wk),
    supabase.from("sleep_logs").select("night_of, hours").gte("night_of", addDays(wk, -1)),
    supabase.from("coach_reads").select("kind, headline, signals, created_at").order("created_at", { ascending: false }).limit(10),
    supabase.from("step_logs").select("day, steps").gte("day", wk).lt("day", today),
    // Body: the two latest scans with body fat or muscle, to show direction rather than distance from the goal.
    supabase.from("scans").select("scanned_on, body_fat_pct, muscle_mass_kg").or("body_fat_pct.not.is.null,muscle_mass_kg.not.is.null").order("scanned_on", { ascending: false }).limit(2),
    // Nutrition card (Food tab): the same 14 days, for the Coach's one food line on the Food row.
    supabase.from("food_logs").select("id, day, name, kcal, protein_g, carbs_g, fat_g, source").gte("day", addDays(today, -13)).lte("day", today),
    supabase.from("weigh_ins").select("measured_on, weight_kg").gte("measured_on", addDays(today, -30)).order("measured_on", { ascending: false }),
    getActiveBreak(supabase, today),
  ]);


  // The Coach: latest read for the punch line, latest workout read for the lifts and the next move.
  type ReadRow = { kind: string; headline: string; signals: { punch?: string | null; lifts?: LiftSignal[] } | null; created_at: string };
  const rs = (reads ?? []) as ReadRow[];
  const latest = rs[0];
  const lastSession = rs.find((r) => r.kind === "session" && Array.isArray(r.signals?.lifts));
  const liftSigs = (lastSession?.signals?.lifts ?? []) as LiftSignal[];
  const punch = latest?.signals?.punch ?? (latest ? (headline(latest.headline).head ?? latest.headline).split(/(?<=[.!?])\s/)[0] : "Log a workout and the Coach will check in.");
  // "Up" means heavier than the time before, the same thing the Coach's headline counts. The next-session calls go in words underneath.
  const heavier = (l: LiftSignal) => (l.change?.kg ?? 0) > 0 && l.change?.from != null && l.top != null;
  const tiles: LiftTile[] = liftSigs.map((l) => (heavier(l) ? "up" : l.call === "back_off" ? "down" : "hold"));
  const ready = liftSigs.filter((l) => l.call === "up" && !heavier(l)).length;
  const reset = liftSigs.filter((l) => l.call === "back_off").length;
  const liftNote = [reset ? `${reset} to reset next time` : null, ready ? `${ready} ready to go heavier` : null].filter(Boolean).join(" · ") || null;
  const nextLift = liftSigs.map((l) => ({ l, c: liftChange(l, units) })).find((x) => x.c);

  // The last 7 days. Sleep is filed under the night before (night_of = day - 1).
  const sleepBy = new Map(((sleeps ?? []) as { night_of: string; hours: number | string | null }[]).map((r) => [addDays(r.night_of, 1), r.hours == null ? null : Number(r.hours)]));
  const moodBy = new Map(((moods ?? []) as { day: string; mood: number | null }[]).map((r) => [r.day, r.mood]));
  // Steps leave today out: the count is still growing.
  const stepsBy = new Map(((stepRows ?? []) as { day: string; steps: number | string }[]).map((r) => [r.day, Number(r.steps)]));
  const stepSeries: DayVal[] = days.map((d) => ({ d, v: d >= today ? null : stepsBy.get(d) ?? null, future: d >= today }));
  const series = (m: Map<string, number | null>): DayVal[] => days.map((d) => ({ d, v: d > today ? null : m.get(d) ?? null, future: d > today }));

  // Rows.
  const splitDays = program.filter((d) => d.program === "split").length || 4;
  // Days marked sick in the morning check-in don't count against the week.
  const sickDays = ((moods ?? []) as { day: string; sick: boolean | null }[]).filter((r) => r.sick && r.day <= today).length;
  // Over any 7 days, one short of the full split still counts as on track (weekends off, life happens).
  // On a break your own weekly target is the bar.
  const expected = Math.max(0, Math.min(splitDays - 1, brk?.workouts_per_week ?? Infinity) - sickDays);
  const done = weekDone ?? 0;
  const tK = profile.target_kcal ?? null;
  const full = dayTotals((food ?? []) as { day: string; kcal: number; protein_g: number }[]).filter((d) => d.kcal >= 1000);
  const fullBy = new Map(full.map((d) => [d.day, d]));
  const tP = profile.protein_g ?? null;
  // One dot per finished day this week: protein hit (green) or missed (red); empty when not a full logged day.
  const proteinDots = days.filter((d) => d < today).map((d) => { const f = fullBy.get(d); return f && tP ? f.protein >= tP : null; });
  const avgKcal = full.length ? full.reduce((t, d) => t + d.kcal, 0) / full.length : null;
  const [s0, s1] = (bodyScans ?? []) as { scanned_on: string; body_fat_pct: number | string | null; muscle_mass_kg: number | string | null }[];
  const num = (v: number | string | null | undefined) => (v == null ? null : Number(v));
  const fat0 = num(s0?.body_fat_pct), fat1 = num(s1?.body_fat_pct), m0 = num(s0?.muscle_mass_kg), m1 = num(s1?.muscle_mass_kg);
  // Body row leads with weight: the latest weigh-in against the one about a week before it.
  const wRows = ((weighs ?? []) as { measured_on: string; weight_kg: number | string }[]).map((r) => ({ d: r.measured_on, kg: Number(r.weight_kg) }));
  const w0 = wRows[0] ?? null;
  const wPrev = w0 ? (wRows.find((r) => r.d <= addDays(w0.d, -6)) ?? wRows[1] ?? null) : null;
  const body = s0 || w0 ? {
    weightKg: w0?.kg ?? null,
    weightChangeKg: w0 && wPrev ? Math.round((w0.kg - wPrev.kg) * 10) / 10 : null,
    weightDays: w0 && wPrev ? Math.round((Date.parse(w0.d) - Date.parse(wPrev.d)) / 86400000) : null,
    fat: fat0,
    fatDown: fat0 != null && fat1 != null ? fat0 <= fat1 : null,
    // Tanita muscle wobbles a few hundred grams scan to scan: under 0.3 kg counts as holding.
    muscle: s0 && m0 != null && m1 != null ? (m0 - m1 >= 0.3 ? "up" as const : m1 - m0 >= 0.3 ? "down" as const : "holding" as const) : null,
  } : null;

  return (
    <main className="screen" style={{ gap: 22 }}>
      <PageHeader gear title="Progress" />

      <CoachReadVisual
        punch={writeDates(punch)}
        body={body}
        units={units}
        lifts={tiles}
        liftNote={liftNote}
        workouts={{ done, good: done >= expected }}
        sleep={series(sleepBy)} steps={stepSeries} mood={series(moodBy)}
        food={{ protein: proteinDots, avgKcal, targetKcal: tK, note: analyzePlate((plateRows ?? []) as PlateRow[], { today, targetKcal: tK, targetProtein: tP }).short }}
        next={nextLift ? { text: `${nextLift.l.name} ${nextLift.c!.short}` } : null}
      />

      <div className="prows">
        <Row href="/progress/coverage" title="Muscle coverage" sub="Which muscles you hit this week, and which you missed" />
        <Row href="/coach" title="Coach reads" sub="Every read, with the why behind each change" />
      </div>

      <AskBox />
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

