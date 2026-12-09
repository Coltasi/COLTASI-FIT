import { notFound } from "next/navigation";
import { getCandidates, getContext, getDoneSetsByLift, getExerciseRows, getLastTimes } from "@/lib/data";
import { GROUPS, balance, extrasFor, muscleOf, pickNudge, type Extra, type Group } from "@/lib/muscles";
import { addDays } from "@/lib/dates";
import { AB_POOL, abFamily, type AbPick } from "@/lib/finisher";
import { SessionView, type SEx } from "./session-view";
import { LoggedView } from "./logged-view";
import { sleepSignal, type LiftSignal, type Night } from "@/lib/coach-signals";
import { liftChange } from "@/components/coach-plan";
import { getOwed, owedFor } from "@/lib/owed";
import { isSetEffort } from "@/lib/set-effort";
import { gradeSession, liftOutcome, type LiftLike } from "@/lib/effort";
import type { NightRow, SessionLiftRow, SignalsJson } from "@/lib/rows";

export default async function SessionPage({ params, searchParams }: PageProps<"/train/session/[id]">) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const { supabase, units, today, profile } = await getContext();
  const { data: s } = await supabase
    .from("sessions")
    .select("id, kind, title, status, session_date, feel, pain_areas, notes, effort, warmup, warmup_min, warmup_done, finisher, finisher_moves, finisher_done, cooldown, cooldown_done, edit_snapshot, session_exercises(id, exercise_id, position, target_sets, rep_range, sub_for, added, one_off, skipped_reason, skill, exercises(name), session_sets(id, set_no, weight_kg, reps, done, effort))")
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
    const [{ data: rd }, { count: weekHard }] = await Promise.all([
      supabase.from("coach_reads").select("signals").eq("kind", "session").eq("source_id", s.id).order("created_at", { ascending: false }).limit(1),
      supabase
      .from("session_sets")
      .select("id, session_exercises!inner(sessions!inner(session_date, status))", { count: "exact", head: true })
      .eq("done", true)
      .in("effort", ["hard", "failed"])
      .eq("session_exercises.sessions.status", "done")
      .gte("session_exercises.sessions.session_date", weekStart)
      .lte("session_exercises.sessions.session_date", weekEnd),
    ]);
    const sigLifts = (rd?.[0]?.signals as SignalsJson<LiftLike>)?.lifts ?? [];
    const verdict = gradeSession(sigLifts, ses.filter((x) => x.skipped_reason && !x.skill).length);
    const outcomeByName = new Map((sigLifts as (LiftLike & { name?: string })[]).map((l) => [String(l.name ?? "").toLowerCase(), liftOutcome(l)]));
    return (
      <LoggedView
        id={s.id}
        saved={sp.saved === "1"}
        title={s.title}
        date={s.session_date}
        status={s.status}
        units={units}
        verdict={verdict}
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

  // Everything the live workout needs, fetched in one go.
  const [allEx, candidates, last, { data: reads }, { data: nights }, owedAll, doneByLift, { data: finRows }, { data: finLib }] = await Promise.all([
    getExerciseRows(supabase),
    getCandidates(supabase, s.id),
    getLastTimes(supabase, [...new Set(ses.map((x) => x.exercise_id))], s.id),
    supabase.from("coach_reads").select("signals").not("signals", "is", null).order("created_at", { ascending: false }).limit(15),
    supabase.from("sleep_logs").select("night_of, hours, wake_feeling, flags").order("night_of", { ascending: false }).limit(14),
    getOwed(supabase, today),
    getDoneSetsByLift(supabase),
    supabase.from("sessions").select("session_date, finisher_moves").eq("status", "done").gte("session_date", addDays(today, -30)).not("finisher_moves", "is", null).order("session_date", { ascending: false }),
    supabase.from("finishers").select("moves").eq("is_default", true).limit(1),
  ]);
  const exRows = (allEx ?? []) as { id: string; name: string }[];
  const nameById = new Map(exRows.map((e) => [e.id, e.name]));
  const owed = owedFor(owedAll, s.title, ses.map((x) => x.exercises?.name ?? ""));

  // Coach's call for each lift: the newest read that mentions it. Going up waits for a good night.
  const calls = new Map<string, LiftSignal>();
  for (const r of (reads ?? []) as { signals: SignalsJson<LiftSignal> }[]) for (const l of r.signals?.lifts ?? []) {
    const k = l.name.toLowerCase();
    if (!calls.has(k)) calls.set(k, l);
  }
  const easeOff = sleepSignal(((nights ?? []) as NightRow[]).map((n) => ({ ...n, hours: Number(n.hours), flags: n.flags ?? [] })) as Night[], today).call === "ease";
  const coachFor = (name: string) => {
    const l = calls.get(name.toLowerCase());
    if (!l || (easeOff && l.call === "up")) return null;
    const c = liftChange(l, units);
    return c ? { tone: c.tone, text: c.short, kg: l.bodyweight ? null : l.nextKg } : null;
  };

  const exercises: SEx[] = ses.map((x) => ({
    id: x.id,
    exerciseId: x.exercise_id,
    name: x.exercises?.name ?? "",
    plan: `${x.target_sets} × ${x.rep_range ?? "?"}`,
    subFor: x.sub_for ? nameById.get(x.sub_for) ?? null : null,
    skipped: x.skipped_reason ?? null,
    skill: !!x.skill,
    added: !!x.added || !!x.one_off,
    last: last.get(x.exercise_id) ?? null,
    coach: coachFor(x.exercises?.name ?? ""),
    sets: [...(x.session_sets ?? [])]
      .sort((a, b) => a.set_no - b.set_no)
      .map((z) => ({ id: z.id, set_no: z.set_no, weight_kg: z.weight_kg == null ? null : Number(z.weight_kg), reps: z.reps, done: z.done, effort: isSetEffort(z.effort) ? z.effort : null })),
  }));


  // "Want more?": weekly sets per muscle group, the Coach's one nudge, and up to 3 extras per group.
  // Ab finisher moves live on the session, not as lifts: count the done ones as core, and offer them first for core.
  type FinMove = { name?: string; dose?: string; sets?: number; done?: boolean };
  const okMove = (m: FinMove) => !!m.name && !/^none$/i.test(m.name.trim());
  const finDone = ((finRows ?? []) as { session_date: string; finisher_moves: FinMove[] | null }[])
    .flatMap((r) => (Array.isArray(r.finisher_moves) ? r.finisher_moves : []).filter((m) => m.done && okMove(m)).map((m) => ({ name: m.name!.trim(), date: r.session_date, sets: Math.max(1, Number(m.sets) || 3), dose: (m.dose ?? "").trim() })));
  const lastByFamily = new Map<string, string>();
  for (const m of finDone) if (!lastByFamily.has(abFamily(m.name))) lastByFamily.set(abFamily(m.name), m.date);
  const libMoves = (((finLib ?? [])[0] as { moves?: FinMove[] } | undefined)?.moves ?? []).filter(okMove);
  // Your ab list is the pick list (what you chose to keep). With no list yet: past moves, then built-ins.
  const source = libMoves.length
    ? libMoves.map((x) => ({ name: x.name!.trim(), sets: Math.max(1, Number(x.sets) || 3), dose: (x.dose ?? "").trim() }))
    : [...finDone.map((m) => ({ name: m.name, sets: m.sets, dose: m.dose })), ...AB_POOL.map((x) => ({ name: x.name, sets: 3, dose: x.dose }))];
  const abPool: AbPick[] = [];
  const famSeen = new Set<string>();
  for (const m of source) {
    const f = abFamily(m.name);
    if (famSeen.has(f)) continue;
    famSeen.add(f);
    abPool.push({ name: m.name, sets: m.sets, dose: m.dose, lastDone: lastByFamily.get(f) ?? null });
  }
  // Core suggestions in Want more come from the same list, most recently done first.
  const own: Extra[] = [...abPool].sort((x, y) => ((y.lastDone ?? "") > (x.lastDone ?? "") ? 1 : -1)).map((m) => {
    const mm = muscleOf(m.name);
    return { name: m.name, group: "core" as Group, target: mm?.group === "core" ? mm.target : "Abs", sets: m.sets, reps: m.dose, lastKg: null, lastDone: m.lastDone };
  });
  const lastWorkoutMoves = finDone.filter((m) => m.date === finDone[0]?.date).map((m) => m.name);
  const todayFinisher = (Array.isArray(s.finisher_moves) ? (s.finisher_moves as FinMove[]) : []).filter(okMove).map((m) => m.name!.trim());
  const inSession = [...ses.map((x) => x.exercises?.name ?? ""), ...todayFinisher];
  const idByName = new Map(exRows.map((e) => [e.name.toLowerCase(), e.id]));
  const status = balance([...doneByLift, ...finDone.map((m) => ({ name: m.name, date: m.date, doneSets: m.sets, group: "core" as Group }))], today);
  const menuIds = [...new Set(GROUPS.flatMap((g) => extrasFor(g, [], () => null).map((e) => idByName.get(e.name.toLowerCase()))).filter((x): x is string => !!x))];
  const menuLast = await getLastTimes(supabase, menuIds, s.id);
  const lastKg = (name: string) => { const id = idByName.get(name.toLowerCase()); return (id && menuLast.get(id)?.top) || null; };
  const focusActive = profile.focus_group && profile.focus_until && profile.focus_until >= today && (GROUPS as readonly string[]).includes(profile.focus_group);
  const focus = focusActive ? { group: profile.focus_group as Group, weeksLeft: Math.max(1, Math.ceil((Date.parse(profile.focus_until + "T12:00:00Z") - Date.parse(today + "T12:00:00Z")) / (7 * 864e5))) } : null;
  const nudge = s.edit_snapshot == null ? pickNudge({ title: s.title, status, inSession, lastKg, focus, own }) : null;
  const extras = Object.fromEntries(GROUPS.map((g) => [g, extrasFor(g, inSession, lastKg, g === "shoulders" && status.sideDeltsPerWeek < 4 ? ["Side delts"] : [], own)])) as Record<Group, ReturnType<typeof extrasFor>>;

  return (
    <SessionView
      key={exercises.map((e) => `${e.id}:${e.sets.length}`).join(",")}
      session={{
        id: s.id, kind: s.kind, title: s.title,
        warmup: s.warmup, warmup_min: s.warmup_min, warmup_done: s.warmup_done, cooldown: s.cooldown, cooldown_done: s.cooldown_done,
        finisher: !!s.finisher, finisher_done: s.finisher_done,
        finisher_moves: (Array.isArray(s.finisher_moves) ? s.finisher_moves : []) as { name: string; dose: string; sets?: number; done?: boolean }[],
        editing: s.edit_snapshot != null,
      }}
      checkIn={{ feel: s.feel ?? null, pains: s.pain_areas ?? [], notes: s.notes ?? null, effort: s.effort ?? null }}
      initialOpen={typeof sp.open === "string" ? sp.open : null}
      exercises={exercises}
      candidates={candidates}
      owed={owed}
      units={units}
      more={{ status: status.groups, nudge, extras, focus: focus?.group ?? null }}
      abPool={abPool}
      abSkip={lastWorkoutMoves}
    />
  );
}
