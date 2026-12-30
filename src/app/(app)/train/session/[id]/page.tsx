import { notFound } from "next/navigation";
import { getContext } from "@/lib/data";
import { LoggedView } from "./logged-view";
import { LiveSession } from "./live-session";
import { buildLiveProps, loadLiveShared } from "@/lib/live-props";
import { isSetEffort } from "@/lib/set-effort";
import { getBreaks, isHolidayWorkout } from "@/lib/breaks";
import { HOLIDAY_VERDICT, gradeSession, liftOutcome, type LiftLike } from "@/lib/effort";
import type { SessionLiftRow, SignalsJson } from "@/lib/rows";
export default async function SessionPage({ params, searchParams }: PageProps<"/train/session/[id]">) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const { supabase, units, today, profile } = await getContext();
  const { data: s } = await supabase
    .from("sessions")
    .select("id, kind, title, status, session_date, feel, pain_areas, notes, effort, warmup, warmup_min, warmup_done, stretch, stretch_done, finisher, finisher_moves, finisher_done, cooldown, cooldown_done, edit_snapshot, session_exercises(id, exercise_id, position, target_sets, rep_range, sub_for, added, one_off, skipped_reason, skill, exercises(name), session_sets(id, set_no, weight_kg, reps, done, effort))")
    .eq("id", id)
    .single();
  if (!s) notFound();

  const ses = ((s.session_exercises ?? []) as unknown as SessionLiftRow[]).sort((a, b) => a.position - b.position);

  if (s.status !== "in_progress") {
    // Hard sets across this session's week (Sunday to Saturday), finished workouts only.
    const d = new Date(s.session_date + "T12:00:00Z");
    d.setUTCDate(d.getUTCDate() - d.getUTCDay());
    const weekStart = d.toISOString().slice(0, 10);
    d.setUTCDate(d.getUTCDate() + 6);
    const weekEnd = d.toISOString().slice(0, 10);
    const [{ data: rd }, { count: weekHard }, breaks] = await Promise.all([
      supabase.from("coach_reads").select("signals").eq("kind", "session").eq("source_id", s.id).order("created_at", { ascending: false }).limit(1),
      supabase
      .from("session_sets")
      .select("id, session_exercises!inner(sessions!inner(session_date, status))", { count: "exact", head: true })
      .eq("done", true)
      .in("effort", ["hard", "failed"])
      .eq("session_exercises.sessions.status", "done")
      .gte("session_exercises.sessions.session_date", weekStart)
      .lte("session_exercises.sessions.session_date", weekEnd),
      getBreaks(supabase),
    ]);
    const sigLifts = (rd?.[0]?.signals as SignalsJson<LiftLike>)?.lifts ?? [];
    const holiday = isHolidayWorkout(s.kind, s.session_date, breaks);
    const verdict = holiday ? HOLIDAY_VERDICT : gradeSession(sigLifts, ses.filter((x) => x.skipped_reason && !x.skill).length);
    const outcomeByName = new Map(((holiday ? [] : sigLifts) as (LiftLike & { name?: string })[]).map((l) => [String(l.name ?? "").toLowerCase(), liftOutcome(l)]));
    return (
      <LoggedView
        id={s.id}
        saved={sp.saved === "1"}
        title={s.title}
        date={s.session_date}
        status={s.status}
        units={units}
        verdict={verdict}
        holiday={holiday}
        weekHard={weekHard ?? 0}
        checkIn={{ feel: s.feel ?? null, pains: s.pain_areas ?? [], notes: s.notes ?? null, effort: s.effort ?? null }}
        lifts={ses.map((x) => ({
          id: x.id,
          name: x.exercises?.name ?? "",
          skipped: x.skipped_reason ?? null,
          skill: !!x.skill,
          outcome: outcomeByName.get((x.exercises?.name ?? "").toLowerCase()) ?? null,
          sets: (x.session_sets ?? []).filter((z) => z.done).sort((a, b) => a.set_no - b.set_no)
            .map((z) => ({ weight_kg: z.weight_kg == null ? null : Number(z.weight_kg), reps: z.reps, effort: isSetEffort(z.effort) ? z.effort : null })),
        }))}
      />
    );
  }

  // Everything the live workout needs. The phone keeps a copy so the workout opens with no signal.
  const shared = await loadLiveShared(supabase, today, s.id);
  const props = await buildLiveProps(supabase, { today, units, profile }, shared, { ...s, lifts: ses }, typeof sp.open === "string" ? sp.open : null);
  return <LiveSession props={props} />;
}
