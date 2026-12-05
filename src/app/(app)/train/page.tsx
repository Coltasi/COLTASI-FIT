import Link from "next/link";
import { PageHeader } from "@/components/ui";
import { liftChange } from "@/components/coach-plan";
import type { LiftSignal } from "@/lib/coach-signals";
import { IconKettlebell } from "@/components/icons";
import { CustomButton } from "./choose/custom-button";
import { startCustom } from "./actions";
import { getContext, getFinishers, getLastTimes, getProgram, getWeekState } from "@/lib/data";
import { daysBetween, fmtDow, weekStartOf as week0 } from "@/lib/dates";
import { StartForm } from "./start-form";
import { WeekPlan } from "./week-plan";
import { WorkoutOptions } from "./session/[id]/workout-options";
import { dayColor } from "@/lib/day-colors";
import { SkipDayButton, SkippedToday } from "./skip-day";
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
  const [program, week, { data: weekRows }] = await Promise.all([
    programP,
    getWeekState(supabase, today, programP),
    supabase.from("sessions").select("id, title, kind, session_date, started_at").eq("status", "done").gte("session_date", week0(today)).order("session_date").order("started_at"),
  ]);
  // Every workout done this week, in order (split, custom and kettlebell alike), then the Split days still to do.
  const weekDone = (weekRows ?? []) as { id: string; title: string; kind: string; session_date: string }[];
  const chosenId = typeof sp.day === "string" ? sp.day : undefined;
  const day = program.find((d) => d.id === chosenId) ?? week.nextDay;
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
  const suggested = !!day && day.id === week.nextDay?.id;
  // Skip is offered for the next workout in the rotation, before anything is started or done today.
  const canSkip = !skip && !week.inProgress && !week.doneToday.length && suggested && !!day;

  // "This week" follows the workout picked with Change. A picked Kettlebell day, or a Split day already
  // done this week, has no to-do tile of its own, so it gets one.
  // On a break the Split waits: the only to-do tile is the next holiday workout.
  // The week holds 5 workouts at most: what you've done, then the next Split days in the rotation to fill it.
  // Next week continues the rotation from there.
  const WEEK = 5;
  const left = Math.max(0, WEEK - weekDone.length);
  const todo = week.brk ? [] : week.rotation.slice(0, left);
  const tileOf = (d: { id: string; name: string; program: string; day_order: number }) => ({
    id: d.id,
    label: d.program === "kettlebell" ? "KB" : d.program === "holiday" ? (d.day_order === 1 ? "Hol A" : "Hol B") : d.name,
    color: dayColor(d.name, d.program === "split" ? null : d.program),
  });
  // On a break the only upcoming tile is the suggested holiday workout.
  const todoTiles = week.brk && week.nextDay ? [week.nextDay] : todo;
  const color = day ? dayColor(day.name, day.program === "split" ? null : day.program) : "var(--navy-fill)";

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

      {skip ? <SkippedToday dayName={skip.day_name} reason={skip.reason} note={skip.note} /> : null}

      <WeekPlan
        count={week.doneThisWeek}
        cap={WEEK}
        selectedId={day?.id ?? null}
        nextId={week.nextDay?.id ?? null}
        done={weekDone.map((x) => ({
          id: x.id, sessionId: x.id,
          dow: x.session_date === today ? "Today" : fmtDow(x.session_date),
          label: x.kind === "custom" ? "Custom" : x.kind === "kettlebell" ? "KB" : x.title,
          color: dayColor(x.title, x.kind === "split" ? null : x.kind),
        }))}
        todo={todoTiles.map(tileOf)}
        nextWeek={[]}
      />

      {day ? (
        <section style={{ background: color, color: "#fff", borderRadius: 24, padding: "20px 20px 22px", display: "flex", flexDirection: "column", gap: 8 }} aria-label="Selected workout">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
            <p className="eyebrow" style={{ color: "rgba(255,255,255,.85)" }}>
              {suggested ? (week.brk ? "Holiday mode · next up" : "Next up") : "You picked"}
            </p>
          </div>
          <h2 className="feature-title" style={{ fontSize: 34 }}>{day.name}</h2>
          <p style={{ fontSize: 17, fontWeight: 600 }}>{day.exercises.length} exercises · {totalSets} sets</p>
          <p style={{ fontSize: 16, color: "rgba(255,255,255,.85)" }}>{lastAgo ? `Last trained ${lastAgo}` : "First time on this day"}</p>
          {!week.inProgress ? (
            <div style={{ display: "flex", marginTop: 6 }}>
              <Link prefetch={false} href="/train/choose" className="pill" style={{ background: "#fff", borderColor: "#fff", color }}>Change workout</Link>
            </div>
          ) : null}
          {!suggested && week.nextDay ? (
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap", marginTop: 4, paddingTop: 10, borderTop: "1px solid rgba(255,255,255,.25)" }}>
              <span style={{ fontSize: 15, fontWeight: 600 }}>Next in your rotation is {week.nextDay.name}</span>
              <Link prefetch={false} scroll={false} href="/train" className="pill" style={{ background: "#fff", borderColor: "#fff", color }}>Back to {week.nextDay.name}</Link>
            </div>
          ) : null}
        </section>
      ) : null}

      {day ? (
        <StartForm
          dayId={day.id}
          dayName={day.name}
          units={units}
          finishers={finishers}
          lifts={day.exercises.map((e) => {
            const call = calls.get(e.name.toLowerCase());
            const c = call ? liftChange(call, units) : null;
            return {
              key: `${e.position}:${e.exercise_id}`,
              position: e.position,
              name: e.name,
              plan: `${e.target_sets} sets × ${e.rep_range}${e.sub_for && e.sub_for.name !== e.name ? ` · in for ${e.sub_for.name}` : e.added ? " · added last time" : ""}`,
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

      {canSkip ? <SkipDayButton dayId={day!.id} dayName={day!.name} /> : null}

      {!week.inProgress ? (
        <section style={{ display: "flex", flexDirection: "column", gap: 10 }} aria-label="Something different">
          <h2 className="sec" style={{ fontSize: 17 }}>Something different?</h2>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0,1fr))", gap: 10 }}>
            {program.filter((d) => d.program === "kettlebell" || (week.brk && d.program === "holiday")).map((d) => (
              <Link key={d.id} prefetch={false} scroll={false} href={`/train?day=${d.id}`} className="logtile">
                <span className="logtile-ic"><IconKettlebell size={22} /></span>
                <span className="logtile-t">{d.program === "kettlebell" ? "Kettlebell" : d.name}</span>
                <span className="logtile-s">{d.exercises.length} lifts</span>
              </Link>
            ))}
            <form action={startCustom} style={{ display: "contents" }}><CustomButton /></form>
          </div>
          <p className="cap">Or tap Change workout to pick any day instead of {week.nextDay?.name ?? "the next one"}.</p>
        </section>
      ) : null}
    </main>
  );
}

const ago = (n: number) => (n <= 0 ? "today" : n === 1 ? "yesterday" : `${n} days ago`);

