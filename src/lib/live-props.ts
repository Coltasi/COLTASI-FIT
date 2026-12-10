import { getCandidates, getDoneSetsByLift, getExerciseRows, getLastTimes, type Profile, type Supa } from "@/lib/data";
import { GROUPS, balance, extrasFor, muscleOf, pickNudge, type Extra, type Group } from "@/lib/muscles";
import { addDays } from "@/lib/dates";
import { AB_POOL, abFamily, type AbPick } from "@/lib/finisher";
import { sleepSignal, type LiftSignal, type Night } from "@/lib/coach-signals";
import { liftChange } from "@/components/coach-plan";
import { getOwed, owedFor, type Owed } from "@/lib/owed";
import { isSetEffort } from "@/lib/set-effort";
import type { Units } from "@/lib/units";
import type { NightRow, SessionLiftRow, SignalsJson } from "@/lib/rows";
import type { LiveProps } from "@/lib/offline/types";
import type { SEx } from "@/app/(app)/train/session/[id]/session-view";

type FinMove = { name?: string; dose?: string; sets?: number; done?: boolean };

/** A live (in-progress) session, from the database or built from a plan for the offline start kit. */
export type LiveSessionRow = {
  id: string; kind: string; title: string;
  warmup: string | null; warmup_min: number; warmup_done: boolean;
  finisher: string | null; finisher_moves: unknown; finisher_done: boolean;
  cooldown: boolean; cooldown_done: boolean; edit_snapshot: unknown;
  feel?: string | null; pain_areas?: string[] | null; notes?: string | null; effort?: string | null;
  lifts: SessionLiftRow[];
};

/** Everything the workout screen needs that doesn't depend on which session it is. Fetched once, shared by every day in the start kit. */
export async function loadLiveShared(supabase: Supa, today: string, excludeSessionId?: string) {
  const [allEx, candidates, { data: reads }, { data: nights }, owedAll, doneByLift, { data: finRows }, { data: finLib }] = await Promise.all([
    getExerciseRows(supabase),
    getCandidates(supabase, excludeSessionId),
    supabase.from("coach_reads").select("signals").not("signals", "is", null).order("created_at", { ascending: false }).limit(15),
    supabase.from("sleep_logs").select("night_of, hours, wake_feeling, flags").order("night_of", { ascending: false }).limit(14),
    getOwed(supabase, today),
    getDoneSetsByLift(supabase),
    supabase.from("sessions").select("session_date, finisher_moves").eq("status", "done").gte("session_date", addDays(today, -30)).not("finisher_moves", "is", null).order("session_date", { ascending: false }),
    supabase.from("finishers").select("moves").eq("is_default", true).limit(1),
  ]);
  return { allEx: (allEx ?? []) as { id: string; name: string }[], candidates, reads, nights, owedAll, doneByLift, finRows, finLib, excludeSessionId };
}
export type LiveShared = Awaited<ReturnType<typeof loadLiveShared>>;

/** The workout screen's props for one live session. Same logic the session page has always used. */
export async function buildLiveProps(supabase: Supa, ctx: { today: string; units: Units; profile: Profile }, sh: LiveShared, s: LiveSessionRow, initialOpen: string | null = null): Promise<LiveProps> {
  const { today, units, profile } = ctx;
  const ses = [...s.lifts].sort((a, b) => a.position - b.position);
  const exRows = sh.allEx;
  const nameById = new Map(exRows.map((e) => [e.id, e.name]));
  const last = await getLastTimes(supabase, [...new Set(ses.map((x) => x.exercise_id))], sh.excludeSessionId);
  const owed: Owed[] = owedFor(sh.owedAll, s.title, ses.map((x) => x.exercises?.name ?? ""));

  // Coach's call for each lift: the newest read that mentions it. Going up waits for a good night.
  const calls = new Map<string, LiftSignal>();
  for (const r of (sh.reads ?? []) as { signals: SignalsJson<LiftSignal> }[]) for (const l of r.signals?.lifts ?? []) {
    const k = l.name.toLowerCase();
    if (!calls.has(k)) calls.set(k, l);
  }
  const easeOff = sleepSignal(((sh.nights ?? []) as NightRow[]).map((n) => ({ ...n, hours: Number(n.hours), flags: n.flags ?? [] })) as Night[], today).call === "ease";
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
  const okMove = (m: FinMove) => !!m.name && !/^none$/i.test(m.name.trim());
  const finDone = ((sh.finRows ?? []) as { session_date: string; finisher_moves: FinMove[] | null }[])
    .flatMap((r) => (Array.isArray(r.finisher_moves) ? r.finisher_moves : []).filter((m) => m.done && okMove(m)).map((m) => ({ name: m.name!.trim(), date: r.session_date, sets: Math.max(1, Number(m.sets) || 3), dose: (m.dose ?? "").trim() })));
  const lastByFamily = new Map<string, string>();
  for (const m of finDone) if (!lastByFamily.has(abFamily(m.name))) lastByFamily.set(abFamily(m.name), m.date);
  const libMoves = (((sh.finLib ?? [])[0] as { moves?: FinMove[] } | undefined)?.moves ?? []).filter(okMove);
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
  const status = balance([...sh.doneByLift, ...finDone.map((m) => ({ name: m.name, date: m.date, doneSets: m.sets, group: "core" as Group }))], today);
  const menuIds = [...new Set(GROUPS.flatMap((g) => extrasFor(g, [], () => null).map((e) => idByName.get(e.name.toLowerCase()))).filter((x): x is string => !!x))];
  const menuLast = await getLastTimes(supabase, menuIds, sh.excludeSessionId);
  const lastKg = (name: string) => { const id = idByName.get(name.toLowerCase()); return (id && menuLast.get(id)?.top) || null; };
  const focusActive = profile.focus_group && profile.focus_until && profile.focus_until >= today && (GROUPS as readonly string[]).includes(profile.focus_group);
  const focus = focusActive ? { group: profile.focus_group as Group, weeksLeft: Math.max(1, Math.ceil((Date.parse(profile.focus_until + "T12:00:00Z") - Date.parse(today + "T12:00:00Z")) / (7 * 864e5))) } : null;
  const nudge = s.edit_snapshot == null ? pickNudge({ title: s.title, status, inSession, lastKg, focus, own }) : null;
  const extras = Object.fromEntries(GROUPS.map((g) => [g, extrasFor(g, inSession, lastKg, g === "shoulders" && status.sideDeltsPerWeek < 4 ? ["Side delts"] : [], own)])) as Record<Group, ReturnType<typeof extrasFor>>;

  return {
    session: {
      id: s.id, kind: s.kind, title: s.title,
      warmup: s.warmup, warmup_min: s.warmup_min, warmup_done: s.warmup_done, cooldown: s.cooldown, cooldown_done: s.cooldown_done,
      finisher: !!s.finisher, finisher_done: s.finisher_done,
      finisher_moves: (Array.isArray(s.finisher_moves) ? s.finisher_moves : []) as { name: string; dose: string; sets?: number; done?: boolean }[],
      editing: s.edit_snapshot != null,
    },
    checkIn: { feel: s.feel ?? null, pains: s.pain_areas ?? [], notes: s.notes ?? null, effort: s.effort ?? null },
    initialOpen,
    exercises,
    candidates: sh.candidates,
    owed,
    units,
    more: { status: status.groups, nudge, extras, focus: focus?.group ?? null },
    abPool,
    abSkip: lastWorkoutMoves,
  };
}
