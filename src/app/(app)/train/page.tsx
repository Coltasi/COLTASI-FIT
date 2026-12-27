import Link from "next/link";
import { cookies } from "next/headers";
import { PICK_COOKIE, pickValue, pickedDay } from "@/lib/train-pick";
import { PageHeader, Section } from "@/components/ui";
import { MuscleMap } from "@/components/muscle-map";
import { finisherLifts } from "@/lib/muscle-map";
import { DEFAULT_AB_MOVES } from "@/lib/finisher";
import { liftChange } from "@/components/coach-plan";
import type { LiftSignal } from "@/lib/coach-signals";
import { getContext, getFinishers, getLastTimes, getProgram, getWeekState } from "@/lib/data";
import { addDays, daysBetween, fmtDow, weekStartOf as week0 } from "@/lib/dates";
import { SOON_DAYS, breakLabel, getBreaks, nextHolidayDay, weekSlots } from "@/lib/breaks";
import { StartForm } from "./start-form";
import { WeekPlan } from "./week-plan";
import { WorkoutOptions } from "./session/[id]/workout-options";
import { dayColor } from "@/lib/day-colors";
import { DayOff } from "./skip-day";
import type { SkipDayReason } from "@/lib/skip-day";

export default async function TrainPage({ searchParams }: PageProps<"/train">) {
  const sp = await searchParams;
  const { supabase, today, units } = await getContext();
  const programP = getProgram(supabase);
  // Not tied to which day is picked, so these start now instead of waiting for the first batch.
  const finishersP = getFinishers(supabase);
  const readsP = supabase.from("coach_reads").select("signals").not("signals", "is", null).order("created_at", { ascending: false }).limit(15);
  // Today's skip, if any (Skip today on this page). Missing table or no row: just no skip.
  const skipP = supabase.from("skipped_days").select("day_name, reason, note").eq("day", today).maybeSingle();
  const [program, week, { data: weekRows }, breaks] = await Promise.all([
    programP,
    getWeekState(supabase, today, programP),
    supabase.from("sessions").select("id, title, kind, session_date, started_at").eq("status", "done").gte("session_date", week0(today)).order("session_date").order("started_at"),
    getBreaks(supabase),
  ]);
  // Every workout done this week, in order (split, custom and kettlebell alike), then the Split days still to do.
  const weekDone = (weekRows ?? []) as { id: string; title: string; kind: string; session_date: string }[];
  // The address wins; without one (tab bar, back), the pick remembered from earlier today.
  const chosenId = typeof sp.day === "string" ? sp.day
    : pickedDay((await cookies()).get(PICK_COOKIE)?.value, today, week.doneToday.length);
  // A break that starts in the next few days: say so, and don't plan Split days that fall inside it.
  const soon = week.brk ? null : breaks.find((b) => b.start_date > today && b.start_date <= addDays(today, SOON_DAYS)) ?? null;
  const brk = week.brk ?? soon;
  const WEEK = 5;
  const slots = brk ? weekSlots(brk, today, { cap: WEEK, done: (weekRows ?? []).length, breakDone: week.breakDone, doneToday: week.doneToday.length > 0 }) : null;
  // Holiday workouts to show, alternating from the next one due.
  const holidayNext = week.brk ? week.nextDay : soon ? nextHolidayDay(program, null) : null;
  const holidayDays = program.filter((d) => d.program === "holiday").sort((a, b) => a.day_order - b.day_order);
  const from = holidayDays.findIndex((d) => d.id === holidayNext?.id);
  const holidayTodo = from < 0 ? [] : Array.from({ length: slots?.holiday ?? 0 }, (_, i) => holidayDays[(from + i) % holidayDays.length]);
  // With no gym day left before the break, the holiday workout is what's next.
  const nextDay = soon && slots && !slots.before && holidayTodo.length ? holidayTodo[0] : week.nextDay;
  const day = program.find((d) => d.id === chosenId) ?? nextDay;
  const [last, finishers, { data: lastOfDay }, { data: reads }, { data: skipRow }] = await Promise.all([
    getLastTimes(supabase, day ? day.exercises.map((e) => e.exercise_id) : []),
    finishersP,
    day
      ? supabase.from("sessions").select("session_date").eq("day_id", day.id).eq("status", "done").order("session_date", { ascending: false }).limit(1)
      : Promise.resolve({ data: null }),
    readsP,
    skipP,
  ]);
  const skip = skipRow as { day_name: string | null; reason: SkipDayReason; note: string | null } | null;
  // The Coach's latest call per lift, shown next to the plan so a changed prescription is never a surprise.
  const calls = new Map<string, LiftSignal>();
  for (const r of (reads ?? []) as { signals: { lifts?: LiftSignal[] } | null }[]) for (const l of r.signals?.lifts ?? []) {
    const k = l.name.toLowerCase();
    if (!calls.has(k)) calls.set(k, l);
  }
  const totalSets = day ? day.exercises.reduce((s, e) => s + e.target_sets, 0) : 0;
  const suggested = !!day && day.id === nextDay?.id;
  // Skip is offered for the next workout in the rotation, before anything is started or done today.
  const canSkip = !skip && !week.inProgress && !week.doneToday.length && suggested && !!day && day.program !== "holiday";

  // "This week" follows the workout picked with Change. A picked Kettlebell day, or a Split day already
  // done this week, has no to-do tile of its own, so it gets one.
  // The week holds 5 workouts at most: what you've done, then the next Split days in the rotation to fill it.
  // A break swaps the days it covers for holiday workouts.
  const left = Math.max(0, WEEK - weekDone.length);
  const tileOf = (d: { id: string; name: string; program: string; day_order: number }) => ({
    id: d.id,
    label: d.program === "kettlebell" ? "KB" : d.program === "holiday" ? (d.day_order === 1 ? "Hol A" : "Hol B") : d.name,
    color: dayColor(d.name, d.program === "split" ? null : d.program),
  });
  const todoTiles = slots
    ? [...week.rotation.slice(0, slots.before), ...holidayTodo, ...week.rotation.slice(slots.before, slots.before + slots.after)]
    : week.rotation.slice(0, left);

  const lastAgo = lastOfDay?.[0] ? ago(daysBetween(lastOfDay[0].session_date, today)) : null;

  return (
    <main className="screen" style={{ gap: 26 }}>
      <PageHeader
        title="Train"
        sub={week.doneToday.length ? `${week.doneToday.map((x) => x.title).join(" + ")} completed today`
          : week.brk ? `Holiday mode: ${week.breakDone} of ${week.brk.workouts_per_week} this week`
          : undefined}
        right={<Link prefetch={false} href="/train/history" className="pill">History</Link>}
      />

      {sp.finished ? (
        <Link prefetch={false} href="/coach" className="card cream" style={{ display: "flex", alignItems: "center", gap: 10, padding: "14px 16px", color: "var(--navy)" }}>
          <span className="ln" style={{ flexGrow: 1 }}>Workout saved. Your coach is reviewing it.</span>
        </Link>
      ) : null}

      {week.inProgress ? (
        <section className="card" style={{ display: "flex", flexDirection: "column", gap: 12, padding: "14px 16px", border: "2px solid var(--rust)", color: "var(--navy)" }} aria-label="Open workout">
          <div>
            <p className="lab" style={{ color: "var(--rust)" }}>{week.inProgress.editing ? "Editing" : "In progress"}</p>
            <p className="ln" style={{ marginTop: 2 }}>{week.inProgress.title}</p>
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <Link prefetch={false} href={`/train/session/${week.inProgress.id}`} className="btn small">Resume</Link>
            <WorkoutOptions sessionId={week.inProgress.id} editing={week.inProgress.editing} label={week.inProgress.editing ? "Cancel edits" : "Restart or cancel"} />
          </div>
        </section>
      ) : null}

      {soon ? (
        <section className="card cream" style={{ padding: "14px 16px", border: "2px solid var(--rust)", display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 6 }} aria-label="Upcoming break">
          <p className="sec">{breakLabel(soon)}: holiday mode {soon.start_date === addDays(today, 1) ? "starts tomorrow" : `starts ${fmtDow(soon.start_date)}`}</p>
          <p className="cap">{mdy(soon.start_date)} to {mdy(soon.end_date)}</p>
          <Link prefetch={false} href={`/settings/breaks?edit=${soon.id}`} className="pill" style={{ marginTop: 6 }}>Edit dates</Link>
        </section>
      ) : null}

      <DayOff skip={skip ? { dayName: skip.day_name, reason: skip.reason, note: skip.note } : null} />

      <WeekPlan
        count={week.doneThisWeek}
        cap={WEEK}
        holiday={brk && (week.brk || slots?.holiday) ? { done: week.breakDone, target: brk.workouts_per_week } : null}
        selectedId={day?.id ?? null}
        nextId={nextDay?.id ?? null}
        done={weekDone.map((x) => ({
          id: x.id, sessionId: x.id,
          dow: x.session_date === today ? "Today" : fmtDow(x.session_date),
          label: x.kind === "custom" ? "Custom" : x.kind === "kettlebell" ? "KB" : x.title,
          color: dayColor(x.title, x.kind === "split" ? null : x.kind),
        }))}
        todo={todoTiles.map(tileOf)}
        nextWeek={[]}
        pickFor={(id) => pickValue(id, today, week.doneToday.length)}
      />

      {day ? (
        <StartForm
          key={day.id}
          dayId={day.id}
          dayName={day.name}
          eyebrow={suggested ? (day.program === "holiday" ? "Holiday mode · next up" : "Next up") : "You picked"}
          meta={`${day.exercises.length} lifts · ${totalSets} sets · ${lastAgo ? `last done ${lastAgo}` : "first time"}`}
          units={units}
          finishers={finishers}
          canChange={!week.inProgress}
          canSkip={canSkip}
          backTo={!suggested && nextDay ? nextDay.name : null}
          lifts={day.exercises.map((e) => {
            const call = calls.get(e.name.toLowerCase());
            const c = call ? liftChange(call, units) : null;
            return {
              key: `${e.position}:${e.exercise_id}`,
              position: e.position,
              name: e.name,
              plan: `${e.target_sets} × ${e.rep_range}${e.sub_for && e.sub_for.name !== e.name ? ` · in for ${e.sub_for.name}` : e.added ? " · added last time" : ""}`,
              lastKg: last.get(e.exercise_id)?.top ?? null,
              hasLast: last.has(e.exercise_id),
              coach: c ? { tone: c.tone, text: c.short } : null,
            };
          })}
          disabled={!!week.inProgress}
        />
      ) : (
        <p className="cap">No program found.</p>
      )}

      {day ? (
        <Section title="Muscles in this workout">
          <div className="card" style={{ padding: "14px 14px 16px" }}>
            <MuscleMap
              lifts={[
                ...day.exercises.map((e) => ({ name: e.name, sets: e.target_sets })),
                ...finisherLifts((finishers.find((f) => f.is_default) ?? { moves: DEFAULT_AB_MOVES }).moves),
              ]}
            />
          </div>
        </Section>
      ) : null}

    </main>
  );
}

const mdy = (iso: string) => `${iso.slice(5, 7)}-${iso.slice(8, 10)}-${iso.slice(0, 4)}`;
const ago = (n: number) => (n <= 0 ? "today" : n === 1 ? "yesterday" : `${n} days ago`);

