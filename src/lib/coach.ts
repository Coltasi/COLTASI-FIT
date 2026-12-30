import { isAssisted } from "@/lib/load";
import { SKIP_DAY_LABEL, isPlanned, isSkipReason, type DayOff } from "./skip-day";
import { fmtDate } from "@/lib/dates";
import { scanHistory, type ScanRow } from "@/lib/scan-history";
import { getContext, getProgram, type Supa } from "@/lib/data";
import { daysBetween } from "@/lib/dates";
import { currentUser } from "@/lib/supabase/user";
import { getSteps, stepSummary } from "@/lib/steps";
import { fetchAll } from "@/lib/fetch-all";
import { groupExercises, type ExerciseRow } from "@/lib/exercise-match";
import { SKIP_LABEL, type SkipReason } from "@/lib/owed";
import { FEEL_LABEL, PAIN_AREAS, PAIN_LABEL, type Feel, type PainArea } from "@/lib/check-in";
import { praise } from "@/lib/praise";
import { kg, liftSignal, sleepSignal, splitDue, type DayDue, type LiftSignal, type Night, type Perf, type SleepSignal } from "@/lib/coach-signals";
import type { FoodRow, HistoryRow, Num, NightRow, WeighRow } from "@/lib/rows";
import { activeBreak, getBreaks, isHolidayWorkout } from "@/lib/breaks";
import { gradeSession } from "@/lib/effort";
import { FULL_DAY_KCAL, kcalOver, proteinHit } from "@/lib/rules";
import { avgFive, mindSignal, type MindSignal } from "@/lib/mind";

export const COACH_MODEL = "claude-haiku-4-5-20251001";

export type ReadKind = "session" | "weigh_in" | "scan";

/** kg per week from a least-squares fit over the given weigh-ins (oldest first or any order). */
export function weeklyRate(points: { measured_on: string; weight_kg: number }[]): number | null {
  if (points.length < 2) return null;
  const sorted = [...points].sort((a, b) => (a.measured_on < b.measured_on ? -1 : 1));
  const x = sorted.map((p) => daysBetween(sorted[0].measured_on, p.measured_on));
  const y = sorted.map((p) => Number(p.weight_kg));
  const n = x.length, mx = x.reduce((a, b) => a + b) / n, my = y.reduce((a, b) => a + b) / n;
  const den = x.reduce((s, xi) => s + (xi - mx) ** 2, 0);
  if (!den) return null;
  const slope = x.reduce((s, xi, i) => s + (xi - mx) * (y[i] - my), 0) / den;
  return slope * 7;
}

/** Days of history the weight trend uses everywhere (Progress, Coach tab, Coach reads). */
export const TREND_DAYS = 42;

/**
 * The one weight trend for the whole app: kg per week over the last six weeks of weigh-ins and scan weights.
 * Needs at least 3 points spanning 2 weeks, so a single odd weigh-in can't swing it.
 */
export function trendRate(points: { measured_on: string; weight_kg: number }[], today: string): number | null {
  const cutoff = new Date(Date.parse(today + "T12:00:00Z") - TREND_DAYS * 86400000).toISOString().slice(0, 10);
  // One point per day: a scan and a weigh-in on the same morning are the same weight, not two votes.
  const byDay = new Map(points.filter((p) => p.measured_on >= cutoff && Number.isFinite(p.weight_kg)).map((p) => [p.measured_on, p]));
  const recent = [...byDay.values()].sort((a, b) => (a.measured_on < b.measured_on ? -1 : 1));
  if (recent.length < 3 || daysBetween(recent[0].measured_on, recent.at(-1)!.measured_on) < 14) return null;
  return weeklyRate(recent);
}

/** Green or red: moving the right way at 70% of the target pace or better. null when there's no rate or target. */
export function onPace(rate: number | null, target: number | null): boolean | null {
  if (rate == null || target == null || target === 0) return null;
  return Math.sign(rate) === Math.sign(target) && Math.abs(rate) >= Math.abs(target) * 0.7;
}

/** Weigh-ins and scan weights from the trend window, as one list. */
export async function trendPoints(supabase: Supa, today: string) {
  const since = new Date(Date.parse(today + "T12:00:00Z") - TREND_DAYS * 86400000).toISOString().slice(0, 10);
  const [{ data: wis }, { data: scans }] = await Promise.all([
    supabase.from("weigh_ins").select("measured_on, weight_kg").gte("measured_on", since),
    supabase.from("scans").select("scanned_on, weight_kg").gte("scanned_on", since).not("weight_kg", "is", null),
  ]);
  return [
    ...((wis ?? []) as WeighRow[]).map((r) => ({ measured_on: r.measured_on, weight_kg: Number(r.weight_kg) })),
    ...((scans ?? []) as { scanned_on: string; weight_kg: Num }[]).map((r) => ({ measured_on: r.scanned_on, weight_kg: Number(r.weight_kg) })),
  ];
}

/** One Messages API call with the app's key. Returns the reply text, or null when there's no key or the call fails. */
/** Like callClaude, but says why there's no text (no key, HTTP status and message, empty reply). */
export async function callClaudeDetailed(body: { system?: string; max_tokens: number; messages: unknown[]; model?: string }): Promise<{ text: string | null; why: string | null }> {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return { text: null, why: "no ANTHROPIC_API_KEY" };
  try {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ ...body, model: body.model ?? COACH_MODEL }),
    });
    if (!res.ok) return { text: null, why: `HTTP ${res.status}: ${(await res.text()).slice(0, 300)}` };
    const j = await res.json();
    const text = typeof j?.content?.[0]?.text === "string" ? j.content[0].text : null;
    return { text, why: text ? null : `no text (stop: ${j?.stop_reason ?? "?"})` };
  } catch (e) {
    return { text: null, why: `fetch failed: ${String(e).slice(0, 200)}` };
  }
}

export async function callClaude(body: { system?: string; max_tokens: number; messages: unknown[]; model?: string }): Promise<string | null> {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return null;
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({ ...body, model: body.model ?? COACH_MODEL }),
  });
  if (!res.ok) return null;
  const j = await res.json();
  return typeof j?.content?.[0]?.text === "string" ? j.content[0].text : null;
}

const r1 = (n: number) => Math.round(n * 10) / 10;
const daysAgo = (iso: string, n: number) => { const d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };

/** Everything the Coach knows, already computed. Stored with each read (coach_reads.signals). */
export type Signals = {
  kind: ReadKind;
  today: string;
  sessionTitle: string | null;
  /** Whose lifts the "Next session" calls are for: the session just finished, or the next split day in the rotation. */
  liftsFor: string | null;
  lifts: LiftSignal[];
  /** What the user told the Coach at the end of the session just finished (all optional). */
  checkIn?: { feel: Feel | null; pains: string[]; note: string | null; repeats: { area: string; times30d: number }[] } | null;
  /** Lifts skipped in the session just finished, and why. */
  skipped?: { lift: string; reason: string }[];
  splitDue: DayDue[];
  /** On a holiday break: the Split waits, and the Coach praises showing up over chasing numbers. */
  holiday?: boolean;
  /** This read is about a holiday workout (travel bells): its lifts carry no progress calls. */
  holidayWorkout?: boolean;
  sleep: SleepSignal;
  /** Last 7 full days of food, on every read: protein days hit, and whether calories run well under target (muscle risk). */
  fuel?: { fullDays: number; proteinHit: number; proteinTarget: number | null; avgKcal: number | null; targetKcal: number | null; wellUnder: boolean } | null;
  /** Only on weigh-in and scan reads. */
  weight: { lines: string[]; latestKg: number | null; rateKgWeek: number | null; targetKgWeek: number | null; behind: boolean } | null;
  /** Workout reads only: drinks logged the day before this session, and how sleep looks after drinking (last 30 days). */
  drinks?: { lastNight: number; sleepAfter: number | null; sleepOther: number | null; nights30: number } | null;
  /** From the Mind tab: check-in scores and new supplements. Never notes or medication. */
  mind?: MindSignal | null;
  /** Days not lifted from Train in the last 14 days (rest day, other sport, or a skip), newest first, with reason and note. */
  dayOff?: DayOff[];
};

/** Drinks logged the day before a session, plus sleep on drinking nights vs other nights over the last 30 days. */
async function drinkSignal(supabase: Supa, sessionDate: string): Promise<Signals["drinks"]> {
  const since = daysAgo(sessionDate, 30);
  const [{ data: d }, { data: nights }] = await Promise.all([
    supabase.from("food_logs").select("day, drinks").eq("source", "drink").gte("day", since).lte("day", sessionDate),
    supabase.from("sleep_logs").select("night_of, hours").gte("night_of", since).lte("night_of", sessionDate),
  ]);
  const perDay = new Map<string, number>();
  for (const r of (d ?? []) as { day: string; drinks: number | null }[]) perDay.set(r.day, (perDay.get(r.day) ?? 0) + (r.drinks ?? 1));
  const lastNight = perDay.get(daysAgo(sessionDate, 1)) ?? 0;
  if (!lastNight) return null;
  const after: number[] = [], other: number[] = [];
  for (const n of (nights ?? []) as { night_of: string; hours: Num }[]) (perDay.has(n.night_of) ? after : other).push(Number(n.hours));
  const avg = (xs: number[]) => (xs.length ? r1(xs.reduce((a, b) => a + b, 0) / xs.length) : null);
  return { lastNight, sleepAfter: after.length >= 2 ? avg(after) : null, sleepOther: other.length >= 3 ? avg(other) : null, nights30: perDay.size };
}

export async function gatherSignals(supabase: Supa, kind: ReadKind, sourceId?: string): Promise<Signals> {
  const user = await currentUser(supabase);
  const { today } = await getContext();
  const [{ data: prof }, { data: exRows }, program, { data: nights }, { data: splitSessions }, history, breaks] = await Promise.all([
    supabase.from("profiles").select("target_rate_kg_week, target_kcal, tdee_kcal, protein_g, kettlebells_kg").eq("id", user?.id ?? "").single(),
    supabase.from("exercises").select("id, name, modality, created_by, created_at"),
    getProgram(supabase),
    supabase.from("sleep_logs").select("night_of, hours, wake_feeling, flags").order("night_of", { ascending: false }).limit(14),
    supabase.from("sessions").select("day_id, session_date").eq("status", "done").eq("kind", "split").not("day_id", "is", null).order("session_date", { ascending: false }).limit(200),
    fetchAll((a, b) => supabase
      .from("session_exercises")
      .select("id, exercise_id, sessions!inner(session_date, status, started_at, kind), session_sets(set_no, weight_kg, reps, done, effort)")
      .eq("sessions.status", "done")
      .order("id")
      .range(a, b)
      .overrideTypes<HistoryRow[], { merge: false }>()),
    getBreaks(supabase),
  ]);
  // Mind check-ins (scores only) and skipped days, in parallel. Missing table or no data: the Coach just goes without.
  const [mind, { data: offRows }] = await Promise.all([
    mindSignal(supabase, today).catch(() => null),
    supabase.from("skipped_days").select("day, day_name, reason, note").gte("day", daysAgo(today, 14)).order("day", { ascending: false }),
  ]);
  const dayOff: DayOff[] = ((offRows ?? []) as { day: string; day_name: string | null; reason: string; note: string | null }[])
    .filter((r) => isSkipReason(r.reason))
    .map((r) => ({ date: r.day, day: r.day_name, reason: r.reason as DayOff["reason"], note: r.note }));

  const onBreak = activeBreak(breaks, today);
  const kettlebells = ((prof?.kettlebells_kg as number[] | null) ?? [8, 12, 16, 20, 24, 30]).map(Number);
  /** The session this read is about was a holiday workout. */
  let holidayWorkout = false;

  // History grouped by exercise (synonyms like "KB Swing" / "Kettlebell Swing" are one lift), oldest first.
  const { keyById } = groupExercises((exRows ?? []) as ExerciseRow[]);
  const modality = new Map(((exRows ?? []) as { id: string; modality: string | null }[]).map((e) => [e.id, e.modality]));
  const keyOf = (id: string) => keyById.get(id) ?? id;
  // Gym and holiday workouts are kept apart: a 12 kg travel bell is not a step back from the gym, or a base to build on.
  const gymPerfs = new Map<string, Perf[]>();
  const holidayPerfs = new Map<string, Perf[]>();
  for (const r of [...history].sort((a, b) => (a.sessions.started_at < b.sessions.started_at ? -1 : 1))) {
    const sets = (r.session_sets ?? []).filter((s) => s.done).sort((a, b) => a.set_no - b.set_no)
      .map((s) => ({ weight_kg: s.weight_kg == null ? null : Number(s.weight_kg), reps: s.reps, effort: s.effort ?? null }));
    if (!sets.length) continue;
    const k = keyOf(r.exercise_id);
    const perfs = isHolidayWorkout(r.sessions.kind, r.sessions.session_date, breaks) ? holidayPerfs : gymPerfs;
    if (!perfs.has(k)) perfs.set(k, []);
    perfs.get(k)!.push({ date: r.sessions.session_date, sets });
  }

  // Split days in rotation order, next one first.
  const lastDone = new Map<string, string>();
  for (const s of (splitSessions ?? []) as { day_id: string; session_date: string }[]) if (!lastDone.has(s.day_id)) lastDone.set(s.day_id, s.session_date);
  const due = splitDue(program.filter((d) => d.program === "split"), lastDone, today);

  const sleep = sleepSignal(((nights ?? []) as NightRow[]).map((n) => ({ ...n, hours: Number(n.hours), flags: n.flags ?? [] })) as Night[], today);
  let ease = sleep.call === "ease";

  // Which lifts get a call: the session just finished, or the next split day in the rotation.
  let sessionTitle: string | null = null;
  let liftsFor: string | null = null;
  let plan: { exercise_id: string; name: string; rep_range: string | null }[] = [];
  let skipped: { lift: string; reason: string }[] = [];
  let checkIn: Signals["checkIn"] = null;
  let easeWhy: "sleep" | "sick" = "sleep";
  let drinks: Signals["drinks"] = null;
  if (kind === "session" && sourceId) {
    const { data: s } = await supabase
      .from("sessions")
      .select("kind, title, session_date, feel, pain_areas, notes, extra_note, session_exercises(exercise_id, position, rep_range, skipped_reason, skill, exercises(name))")
      .eq("id", sourceId)
      .single();
    sessionTitle = s?.title ?? null;
    holidayWorkout = !!s && isHolidayWorkout(s.kind, s.session_date as string, breaks);
    if (s?.session_date) drinks = await drinkSignal(supabase, s.session_date as string);
    const pains = ((s?.pain_areas ?? []) as string[]);
    // What they told the Coach mid-workout (from "Want more?") rides along with the finish notes.
    const note = [s?.notes, s?.extra_note ? `Mid-workout: ${s.extra_note}` : null].filter(Boolean).join(" ") || null;
    if (s?.feel || pains.length || note) {
      // Same niggle flagged again in the last 30 days (this session included)?
      let repeats: { area: string; times30d: number }[] = [];
      if (pains.length) {
        const since = new Date(new Date(today + "T12:00:00Z").getTime() - 30 * 864e5).toISOString().slice(0, 10);
        const { data: recent } = await supabase.from("sessions").select("pain_areas").eq("status", "done").gte("session_date", since).overlaps("pain_areas", pains);
        repeats = pains.map((p) => ({
          area: PAIN_LABEL[p as PainArea] ?? p,
          times30d: Math.max(1, ((recent ?? []) as { pain_areas: string[] | null }[]).filter((r) => (r.pain_areas ?? []).includes(p)).length),
        }));
      }
      checkIn = { feel: (s?.feel as Feel | null) ?? null, pains: pains.map((p) => PAIN_LABEL[p as PainArea] ?? p), note, repeats };
      if (s?.feel === "sick") { ease = true; easeWhy = "sick"; }
    }
    liftsFor = sessionTitle;
    const rows = ((s?.session_exercises ?? []) as unknown as { exercise_id: string; position: number; rep_range: string | null; skipped_reason: string | null; skill: boolean; exercises: { name: string } | null }[]).filter((x) => !x.skill);
    skipped = rows.filter((x) => x.skipped_reason).map((x) => ({ lift: x.exercises?.name ?? "", reason: SKIP_LABEL[x.skipped_reason as SkipReason] ?? x.skipped_reason }));
    plan = rows.sort((a, b) => a.position - b.position)
      .map((x) => ({ exercise_id: x.exercise_id, name: x.exercises?.name ?? "", rep_range: x.rep_range }));
  } else if (due.length) {
    const day = program.find((d) => d.name === due[0].name && d.program === "split");
    liftsFor = day?.name ?? null;
    plan = (day?.exercises ?? []).map((x) => ({ exercise_id: x.exercise_id, name: x.name, rep_range: x.rep_range || null }));
  }
  // Morning check-in: feeling sick (today or yesterday) eases the next session; today's sore spots join any from the workout.
  const { data: body } = await supabase.from("mind_checkins").select("day, sick, pain_areas, body_note").gte("day", daysAgo(today, 1)).order("day", { ascending: false });
  const bodyRows = (body ?? []) as { day: string; sick: boolean | null; pain_areas: string[] | null; body_note: string | null }[];
  const morning = bodyRows.find((r) => r.day === today) ?? null;
  if (bodyRows.some((r) => r.sick)) { ease = true; easeWhy = "sick"; }
  const morningPains = (morning?.pain_areas ?? []).filter((p) => (PAIN_AREAS as string[]).includes(p));
  if (morning?.sick || morningPains.length) {
    const allPains = [...new Set([...(checkIn ? Object.entries(PAIN_LABEL).filter(([, l]) => checkIn!.pains.includes(l)).map(([k]) => k) : []), ...morningPains])];
    let repeats: { area: string; times30d: number }[] = [];
    if (allPains.length) {
      const since = daysAgo(today, 30);
      const [{ data: sp }, { data: mp }] = await Promise.all([
        supabase.from("sessions").select("session_date, pain_areas").eq("status", "done").gte("session_date", since).overlaps("pain_areas", allPains),
        supabase.from("mind_checkins").select("day, pain_areas").gte("day", since).overlaps("pain_areas", allPains),
      ]);
      // One flag per area per day, whether it came from a workout or a morning check-in.
      const days = new Map<string, Set<string>>();
      for (const r of [...((sp ?? []) as { session_date: string; pain_areas: string[] | null }[]).map((x) => ({ d: x.session_date, a: x.pain_areas })), ...((mp ?? []) as { day: string; pain_areas: string[] | null }[]).map((x) => ({ d: x.day, a: x.pain_areas }))])
        for (const a of r.a ?? []) { if (!days.has(a)) days.set(a, new Set()); days.get(a)!.add(r.d); }
      repeats = allPains.map((p) => ({ area: PAIN_LABEL[p as PainArea] ?? p, times30d: Math.max(1, days.get(p)?.size ?? 0) }));
    }
    checkIn = {
      feel: morning?.sick ? "sick" : checkIn?.feel ?? null,
      pains: allPains.map((p) => PAIN_LABEL[p as PainArea] ?? p),
      note: [checkIn?.note, morning?.body_note].filter(Boolean).join(" / ") || null,
      repeats,
    };
  }

  const lifts = plan
    .map((p) => liftSignal({ name: p.name, modality: modality.get(p.exercise_id) ?? null, repRange: p.rep_range, history: (holidayWorkout ? holidayPerfs : gymPerfs).get(keyOf(p.exercise_id)) ?? [] }, kettlebells, ease, easeWhy))
    .filter((x): x is LiftSignal => x != null)
    // Logged and done is enough on holiday: nothing to raise, drop or beat.
    .map((l): LiftSignal => (holidayWorkout ? { ...l, call: "hold", change: null, nextKg: null, stalledFor: 0, line: `${l.name}: done, ${l.reps.join(", ")} reps.` } : l));

  // Fuel: every read looks at the last 7 full days of food, so the Coach can flag low protein or eating far under target.
  let fuel: Signals["fuel"] = null;
  {
    const { data: fr } = await supabase.from("food_logs").select("day, kcal, protein_g").gte("day", daysAgo(today, 7)).lt("day", today);
    const days = new Map<string, { k: number; p: number }>();
    for (const r of (fr ?? []) as { day: string; kcal: Num; protein_g: Num }[]) {
      const t = days.get(r.day) ?? { k: 0, p: 0 };
      t.k += Number(r.kcal); t.p += Number(r.protein_g ?? 0);
      days.set(r.day, t);
    }
    const fullDays = [...days.values()].filter((d) => d.k >= FULL_DAY_KCAL);
    const pT = prof?.protein_g == null ? null : Number(prof.protein_g);
    const kT = prof?.target_kcal == null ? null : Number(prof.target_kcal);
    const avgKcal = fullDays.length ? Math.round(fullDays.reduce((a, d) => a + d.k, 0) / fullDays.length) : null;
    if (fullDays.length >= 3) fuel = {
      fullDays: fullDays.length,
      proteinHit: pT ? fullDays.filter((d) => proteinHit(d.p, pT)).length : 0,
      proteinTarget: pT, avgKcal, targetKcal: kT,
      // 20% or more under target on average for the week is enough to put muscle at risk in a cut.
      wellUnder: !!(kT && avgKcal != null && avgKcal < kT * 0.8),
    };
  }

  // Weight: only on weigh-in and scan reads.
  let weight: Signals["weight"] = null;
  if (kind !== "session") {
    const [pts, stepRows, { data: scans }, { data: food }] = await Promise.all([
      trendPoints(supabase, today),
      getSteps(supabase, today, 14),
      supabase.from("scans").select("scanned_on, weight_kg, body_fat_pct, fat_mass_kg, muscle_mass_kg").order("scanned_on", { ascending: false }).limit(60),
      supabase.from("food_logs").select("day, kcal, source, drinks").gte("day", daysAgo(today, 7)).lt("day", today),
    ]);
    pts.sort((x, y) => (x.measured_on < y.measured_on ? 1 : -1));
    const rate = trendRate(pts, today);
    const target = prof?.target_rate_kg_week == null ? null : Number(prof.target_rate_kg_week);
    // Body fat is the main goal, so fat coming off at pace counts as on track even while the scale is slow.
    const fatRate = trendRate(((scans ?? []) as { scanned_on: string; fat_mass_kg: Num | null }[]).filter((s) => s.fat_mass_kg != null).map((s) => ({ measured_on: s.scanned_on, weight_kg: Number(s.fat_mass_kg) })), today);
    const fatOnPace = onPace(fatRate, target) === true;
    const behind = !fatOnPace && onPace(rate, target) === false;
    const lines: string[] = [];
    if (kind === "scan" && scans?.length) {
      const [a, b] = scans as { scanned_on: string; weight_kg: Num | null; body_fat_pct: Num | null; muscle_mass_kg: Num | null }[];
      const part = (v: Num | null, pv: Num | null | undefined, label: string, u: string) =>
        v == null ? null : `${label} ${r1(Number(v))}${u}${pv != null ? ` (${Number(v) - Number(pv) >= 0 ? "up" : "down"} ${r1(Math.abs(Number(v) - Number(pv)))}${u} since ${fmtDate(b.scanned_on)})` : ""}`;
      const bits = [part(a.body_fat_pct, b?.body_fat_pct, "Body fat", "%"), part(a.muscle_mass_kg, b?.muscle_mass_kg, "muscle", " kg")].filter(Boolean);
      if (bits.length) lines.push(`Scan: ${bits.join(", ")}.`);
      // Muscle as a % of body weight: the number that says whether the cut is keeping muscle.
      const mp = (scans as { weight_kg: Num | null; muscle_mass_kg: Num | null }[])
        .map((x) => (x.weight_kg && x.muscle_mass_kg != null ? (Number(x.muscle_mass_kg) / Number(x.weight_kg)) * 100 : null));
      if (mp[0] != null) {
        const [m0, m1, m2] = mp;
        const best = Math.max(...mp.filter((x): x is number => x != null));
        let line = `Muscle is ${r1(m0)}% of body weight`;
        if (m1 != null) line += ` (${m0 - m1 >= 0 ? "up" : "down"} ${r1(Math.abs(m0 - m1))} points since ${fmtDate(b.scanned_on)})`;
        if (mp.length > 2 && m0 >= best) line += ", the highest yet: the cut is keeping muscle";
        else if (m1 != null && m2 != null && m0 < m1 && m1 < m2) line += `, down two scans in a row: eat closer to target${onBreak ? "" : " and keep sets near failure"} to protect muscle`;
        lines.push(line + ".");
      }
    }
    // Last 7 full days of food (today excluded): days over the calorie target, and what drinks added.
    const tK = prof?.target_kcal == null ? null : Number(prof.target_kcal);
    const byDay = new Map<string, number>();
    let drinkKcal = 0;
    for (const r of (food ?? []) as { day: string; kcal: Num; source: string }[]) {
      byDay.set(r.day, (byDay.get(r.day) ?? 0) + Number(r.kcal));
      if (r.source === "drink") drinkKcal += Number(r.kcal);
    }
    const full = [...byDay].filter(([, k]) => k >= FULL_DAY_KCAL).sort();
    const over = tK ? full.filter(([, k]) => kcalOver(k, tK)) : [];
    const dow = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "long", timeZone: "UTC" });
    if (rate != null && target != null) {
      const ss = stepSummary(stepRows, today);
      const stepsFell = ss.avg7 != null && ss.avgPrev7 != null && ss.avg7 < ss.avgPrev7 * 0.85;
      lines.push(`${rate <= 0 ? "Losing" : "Gaining"} ${r1(Math.abs(rate))} kg a week over six weeks, against a ${r1(Math.abs(target))} kg target.` +
        (fatOnPace && onPace(rate, target) === false ? ` Fat is ${fatRate! < 0 ? "coming off" : "going on"} at ${r1(Math.abs(fatRate!))} kg a week, so you're on track.`
          : !behind ? ` On track. ${praise(today + kind)}, keep it locked in.`
          : over.length >= 2 ? ` You were over your calories on ${over.length} of the last ${full.length} full days. No guilt: you can get back on track, just start today.`
          : stepsFell ? ` Steps fell from ${ss.avgPrev7!.toLocaleString("en-US")} to ${ss.avg7!.toLocaleString("en-US")} a day; get those back first.`
          : full.length >= 4 ? " Your logged calories look on target, so hold them there."
          : " Log your food every day this week so I can see what's holding it up."));
    } else if (pts.length) lines.push(`Latest weigh-in ${kg(pts[0].weight_kg)}.`);
    if (tK && full.length >= 3) {
      lines.push(over.length
        ? `Over ${tK.toLocaleString("en-US")} kcal on ${over.length} of ${full.length} full days (${over.map(([d]) => dow(d)).join(", ")}).`
        : `No day went more than 100 over your ${tK.toLocaleString("en-US")} kcal. Good.`);
    }
    const cr = mind?.newSupplements.find((x) => x.creatine);
    if (cr) lines.push(`You started creatine on ${fmtDate(cr.since)}: expect 1 to 2 kg of water on the scale for a few weeks. That's not fat, so don't react to it.`);
    if (fuel?.wellUnder && fuel.avgKcal && fuel.targetKcal)
      lines.push(`You've averaged ${fuel.avgKcal.toLocaleString("en-US")} kcal a day against a ${fuel.targetKcal.toLocaleString("en-US")} target. That far under can cost muscle; eat closer to target.`);
    if (drinkKcal >= 100) lines.push(`Drinks added about ${Math.round(drinkKcal / 10) * 10} kcal this week.`);
    weight = { lines, latestKg: pts[0]?.weight_kg ?? null, rateKgWeek: rate == null ? null : r1(rate), targetKgWeek: target, behind };
  }

  return { kind, today, sessionTitle, liftsFor, lifts, skipped, checkIn, splitDue: onBreak ? [] : due.slice(0, 4), sleep, weight, fuel, drinks, holiday: !!onBreak, holidayWorkout, mind, dayOff };
}

export type Read = { headline: string; next_session: string | null; recovery: string | null; weight: string | null };

function nextUpLine(s: Signals): string | null {
  const d = s.splitDue[0];
  if (!d) return null;
  return d.daysSince == null ? `Next up: ${d.name} (not done yet).` : `Next up: ${d.name}, last done ${d.daysSince} day${d.daysSince === 1 ? "" : "s"} ago.`;
}

/** Lifts that went heavier or lighter than the session before, from the session just finished. */
function moves(s: Signals) {
  const withKg = s.lifts.filter((l) => l.change?.kg != null && l.change.kg !== 0 && l.change.from != null && l.top != null);
  return {
    heavier: withKg.filter((l) => (l.change!.kg as number) > 0).map((l) => ({ lift: l.name, from: l.change!.from, to: l.top })),
    lighter: withKg.filter((l) => (l.change!.kg as number) < 0).map((l) => ({ lift: l.name, from: l.change!.from, to: l.top })),
  };
}

/** One sentence on a flagged niggle; a repeat in the last month gets a nudge to have it checked. */
function painLine(ci: Signals["checkIn"]): string | null {
  if (!ci?.repeats.length) return null;
  const worst = [...ci.repeats].sort((a, b) => b.times30d - a.times30d)[0];
  if (worst.times30d >= 3) return `That's ${worst.times30d} times this month you've flagged ${worst.area === "Other" ? "that niggle" : `your ${worst.area.toLowerCase()}`}. Worth getting it looked at by a physio.`;
  const areas = ci.pains.map((p) => p.toLowerCase()).filter((a) => a !== "other");
  if (!areas.length) return "Go easy on whatever's niggling you next time. If it's still there, swap out whatever aggravates it.";
  const list = areas.length > 1 ? `${areas.slice(0, -1).join(", ")} and ${areas[areas.length - 1]}` : areas[0];
  return `Go easy on your ${list} next time. If it's still there, swap out whatever aggravates it.`;
}

/** When a Mind check-in suggests the person may be thinking about harming themselves: no coaching, just this. */
export const SUPPORT_LINE = "Rough stretch. Please talk to someone you trust today, or call 024 (Spain) or 988 (US). That matters more than any lift.";

/** Skipped lifting days: praise coming back, and one practical fix when the same reason keeps coming up. */
function dayOffLine(s: Signals): string | null {
  // Rest days and other sports are planned, not missed: only real skips count here.
  const off = (s.dayOff ?? []).filter((d) => !isPlanned(d.reason));
  if (!off.length) return null;
  const count = new Map<string, number>();
  for (const d of off) count.set(d.reason, (count.get(d.reason) ?? 0) + 1);
  const [top, n] = [...count].sort((a, b) => b[1] - a[1])[0];
  if (n >= 3) {
    if (top === "time") return `${n} days skipped for no time in two weeks. On busy days, do the short kettlebell session instead of skipping.`;
    if (top === "sore") return `${n} days skipped for soreness or pain in two weeks. Worth getting it looked at by a physio.`;
    if (top === "tired") return `${n} days skipped for being tired in two weeks. Sleep is the fix: get to bed earlier this week.`;
    if (top === "sick") return `${n} sick days in two weeks. Rest fully, and see a doctor if it isn't lifting.`;
    return `${off.length} days skipped in two weeks. No guilt. Just start the next one.`;
  }
  const last = off[0];
  if (s.kind === "session" && daysAgo(s.today, 3) <= last.date) return `Back after skipping ${last.day ?? "a day"}. That's how it's done.`;
  return null;
}

/** The grade Workout history shows for this session. */
const gradeOf = (s: Signals) => (s.kind === "session" ? gradeSession(s.lifts, s.skipped?.length ?? 0)?.grade ?? null : null);

/** Two short coach-voice sentences reacting to the session, built in code. */
function ruleNote(s: Signals, up: LiftSignal[], stalled: LiftSignal[]): string | null {
  if (s.mind?.support) return SUPPORT_LINE;
  if (s.kind !== "session") {
    // Morning check-in said sick or sore: that comes before anything about weight.
    const bits: string[] = [];
    if (s.checkIn?.feel === "sick") bits.push("Rest today, or keep it very light. Don't chase weights until you're over it.");
    const pain = painLine(s.checkIn);
    if (pain) bits.push(pain);
    const off = dayOffLine(s);
    if (off) bits.push(off);
    return bits.length ? bits.slice(0, 2).join(" ") : null;
  }
  const { heavier, lighter } = moves(s);
  const first: string[] = [];
  const ci = s.checkIn;
  const lowMind = (s.mind?.lowStreak ?? 0) >= 3;
  const offDay = ci?.feel === "sick" || ci?.feel === "low" || lowMind;
  if (lowMind) first.push(`Your mood's been low ${s.mind!.lowStreak} days running, and you still trained. A lighter session is a win, not a slip.`);
  const dr = s.drinks;
  if (ci?.feel === "sick") first.push("Good job showing up while sick. Rest up, and don't chase weights until you're over it.");
  else if (ci?.feel === "low") first.push("Low-energy day, and you still got it done. That counts.");
  const pain = painLine(ci);
  if (pain) first.push(pain);
  // History grades this workout from the same lifts, so the words here have to match it.
  const stepBack = !s.holidayWorkout && gradeOf(s) === "slacked";
  if (first.length >= 2) return first.slice(0, 2).join(" ");
  if (s.holiday && !offDay) first.push(`Holiday workout done. ${praise(s.today + "hol")}. Keeping the habit alive is the whole job right now.`);
  if (heavier.length) first.push(`${stepBack ? "Mixed day: more lifts slipped than climbed. Still," : `${praise(s.today + (s.sessionTitle ?? ""))}.`} ${heavier[0].lift} ${isAssisted(heavier[0].lift) ? "is down to" : "went up to"} ${kg(heavier[0].to as number)}${isAssisted(heavier[0].lift) ? " of help" : ""}${heavier.length > 1 ? `, and ${heavier.length - 1} more lift${heavier.length > 2 ? "s" : ""} went heavier too` : ""}.`);
  else if (up.length) first.push(`Great session. You're ready to go up on ${up[0].name}. You've got this.`);
  if (dr && !offDay) first.unshift(`You showed up after ${dr.lastNight} drink${dr.lastNight === 1 ? "" : "s"} last night. Good.${lighter.length ? ` It showed on ${lighter[0].lift}.` : ""}`);
  else if (lighter.length && !offDay) first.push(`I noticed you went lighter on ${lighter[0].lift} today. Everything okay?`);
  else if (stalled.length && !lowMind) first.push(`${stalled[0].name} has been stuck a while. Lock in, let's break through it.`);
  if (first.length < 2 && s.fuel?.wellUnder && s.fuel.avgKcal && s.fuel.targetKcal)
    first.push(`You've averaged ${s.fuel.avgKcal.toLocaleString("en-US")} kcal against ${s.fuel.targetKcal.toLocaleString("en-US")}. That far under can cost muscle: eat closer to target, especially on training days.`);
  const off = dayOffLine(s);
  if (first.length < 2 && off) first.push(off);
  const sk = s.skipped ?? [];
  if (first.length < 2 && sk.length) first.push(sk.length === 1
    ? `You skipped ${sk[0].lift} (${sk[0].reason}). I'll remind you to fit it in this week.`
    : `You skipped ${sk.length} lifts today. I'll remind you to fit them in this week.`);
  if (!first.length) first.push(s.sleep.call === "ease" ? "Good job showing up on a rough night. Take it easy next time." : `${praise(s.today + "show")}. You showed up. Next time, lock in and chase one more rep per set.`);
  return first.slice(0, 2).join(" ");
}

const HOLIDAY_NEXT = "Same again next time. If the bell feels light, slow each rep down or add a few. No need to go to failure.";

/** The read built straight from the signals. Also the fallback for any field the model gets wrong. */
export function ruleRead(s: Signals): Read {
  // On a break the gym lifts wait, so a weigh-in or scan read doesn't bring them up.
  const waiting = !!s.holiday && s.kind !== "session";
  const up = waiting ? [] : s.lifts.filter((l) => l.call === "up");
  const stalled = waiting ? [] : s.lifts.filter((l) => l.call === "back_off");
  let headline: string;
  const note = ruleNote(s, up, stalled);
  if (s.mind?.support) headline = SUPPORT_LINE;
  else if (note) headline = note;
  else if (s.kind !== "session" && s.weight?.lines.length) headline = s.weight.lines[s.weight.lines.length - 1].split(". ")[0].replace(/\.$/, "") + ".";
  else if (s.sleep.call === "ease") headline = `Ease off next session: ${s.sleep.reasons[0]}.`;
  else if (up.length) headline = up.length === 1 ? `${up[0].name} is ready to go up next time.` : `${up.length} lifts are ready to go up: ${up.slice(0, 3).map((l) => l.name).join(", ")}.`;
  else if (stalled.length) headline = `${stalled[0].name} has stalled for ${stalled[0].stalledFor} sessions. Time to back off or swap it.`;
  else headline = nextUpLine(s) ?? `${s.sessionTitle ?? "Session"} logged.`;

  const lines = waiting || s.holidayWorkout ? [] : s.lifts.map((l) => l.line);
  const head = s.kind === "session" ? (s.liftsFor ? `Next time you do ${s.liftsFor}:` : null) : s.liftsFor ? `For ${s.liftsFor}:` : null;
  const next = [nextUpLine(s), lines.length ? [head, ...lines].filter(Boolean).join("\n") : null].filter(Boolean).join("\n\n");
  return {
    headline,
    next_session: s.holidayWorkout ? HOLIDAY_NEXT : next || null,
    recovery: s.checkIn?.feel === "sick"
      ? "Ease off next session until you're better: keep the same weights, drop one set per lift, no PR attempts. Skip it entirely if it's in your chest."
      : s.drinks && s.drinks.sleepAfter != null && s.drinks.sleepOther != null && s.drinks.sleepAfter < s.drinks.sleepOther - 0.3
      ? `Your sleep after drinking averages ${s.drinks.sleepAfter} h, against ${s.drinks.sleepOther} h without. If you're drinking, put it before a rest day.`
      : s.holiday ? s.sleep.call === "ease" ? `Ease off: ${s.sleep.reasons.join(", ")}. Keep the next one short, or rest.` : "Keep it relaxed. A short workout with the bell you have counts in full."
      : s.sleep.line,
    weight: s.kind !== "session" && s.weight?.lines.length ? s.weight.lines.join(" ") : null,
  };
}

/** Every number in `text` must appear somewhere in the facts we gave the model. */
function numbersOk(text: string, facts: string) {
  const allowed = new Set((facts.match(/\d+(?:\.\d+)?/g) ?? []).map((n) => String(Number(n))));
  return (text.match(/\d+(?:\.\d+)?/g) ?? []).every((n) => allowed.has(String(Number(n))));
}
const WEIGHT_TALK = /weigh|weight loss|kg\s*(a|per|\/)\s*week|calori|kcal|deficit|scale/i;

/**
 * The model rewords the headline and recovery advice from finished facts. The per-lift calls are
 * never sent through the model: they are written in code, so they can't come out wrong.
 */
async function polish(s: Signals, base: Read): Promise<{ read: Read; model: string; punch?: string | null }> {
  // A support read is never reworded by the model.
  if (s.mind?.support) return { read: base, model: "rules" };
  const facts = {
    readType: s.kind,
    workout: s.sessionTitle,
    onHoliday: !!s.holiday,
    holidayWorkout: !!s.holidayWorkout,
    liftCalls: s.holiday && s.kind !== "session" || s.holidayWorkout ? [] : s.lifts.map((l) => ({ lift: l.name, call: l.call, instruction: l.line })),
    ...(s.kind === "session" ? moves(s) : {}),
    grade: s.holidayWorkout ? null : gradeOf(s),
    assistedLifts: s.lifts.filter((l) => isAssisted(l.name)).map((l) => `${l.name}: the kg is machine help, so less is better`),
    skipped: s.skipped ?? [],
    daysSkipped: (s.dayOff ?? []).map((d) => ({ date: d.date, workout: d.day, reason: SKIP_DAY_LABEL[d.reason], note: d.note })),
    checkIn: s.checkIn ? { feel: s.checkIn.feel ? FEEL_LABEL[s.checkIn.feel] : null, pains: s.checkIn.pains, note: s.checkIn.note, painRepeats: s.checkIn.repeats } : null,
    nextUp: nextUpLine(s),
    sleep: { call: s.sleep.call, reasons: s.sleep.reasons, advice: s.holiday ? base.recovery : s.sleep.line },
    drinksLastNight: s.drinks?.lastNight ?? null,
    weight: s.kind === "session" ? null : s.weight?.lines ?? null,
    fuel: s.fuel ?? null,
    mind: s.mind ? { checkInsThisWeek: s.mind.checkIns7, moodAvg: avgFive(s.mind.moodAvg7), moodAvgLastWeek: avgFive(s.mind.moodAvgPrev7), energyAvg: avgFive(s.mind.energyAvg7), anxietyAvg: avgFive(s.mind.anxietyAvg7), lowMoodDaysInARow: s.mind.lowStreak, newSupplements: s.mind.newSupplements.map((x) => x.name), evenings: s.mind.evening } : null,
    draftHeadline: base.headline,
    draftRecovery: base.recovery,
  };
  const factsText = JSON.stringify(facts);
  const text = await callClaude({
    max_tokens: 300,
    system:
      "You are the coach in a personal training app, talking to one person you train. Encouraging, warm, direct and human, like a good personal trainer who believes in them: praise real wins, varying the wording every time (\"Nice work\", \"Well done\", \"Strong work\", \"Big win\", \"Nailed it\", \"That's how it's done\"; say \"Great work\" rarely, at most once in a read), fire them up (\"Lock in\", \"You've got this\"), push when it's earned (\"Come on, you can do better\"), and check in when something looks off. " +
      "`grade` is how the workout compared with last time, and the app shows it to them. If it is \"slacked\", more lifts dropped than rose: say so honestly and kindly, credit any lift in `heavier`, and don't call it a great workout. " +
      "If something slipped (a lighter lift, a skipped lift, a missed day), never guilt them: tell them they can get back on track and to just start now. " +
      "Tie praise to something they actually did, and don't use the same rally phrase twice in one read. " +
      "`daysSkipped` is days in the last two weeks they didn't lift, with the reason and their own note. \"Rest day\" is a planned rest and \"Other sport\" is another activity like mountain biking: neither is a skip, never treat them as missed; an other-sport day is active recovery worth a quick nod, and it may explain tired legs the next day. For real skips, never guilt them. If this read is a workout after a skip, praise them for coming back. Respond to anything specific in a note. If the same reason shows up 3 or more times, suggest one practical fix: a short kettlebell session on days with no time, an earlier night if tired, a physio for pain, a doctor if sick that isn't lifting. " +
      "If `onHoliday` is true they are on a break with only a kettlebell or two: be forgiving, and treat keeping the habit alive as the whole goal. If `holidayWorkout` is true, showing up is the win, so lead with that. In both cases never mention lighter weights, gym numbers, hard sets, failure, pushing harder or adding weight, never call it a step back, and never say \"you can do better\". " +
      "If `skipped` has lifts, say briefly that you'll remind them to come back to it (if sore, tell them to let it recover first). " +
      "`checkIn` is what they told you at the end of this workout or in this morning's check-in (how they felt, any pain, a note). If they are sick, put rest first and don't talk about weight. If they were sick or low on energy, acknowledge it warmly, praise them for showing up, and do NOT ask why a lift was lighter: you already know. If they flagged pain, name the area and tell them to go easy on it; if painRepeats shows 3 or more times in 30 days, suggest a physio or doctor. Never diagnose. Respond to anything specific in the note. " +
      "If `drinksLastNight` is set, mention once, without lecturing, that they trained after drinking, and if a lift is in `lighter` that the drinks likely explain it (so don't ask why). " +
      "If a lift is in `lighter` and they didn't explain it in checkIn, ask about it kindly, e.g. \"I noticed you went lighter on Seated Row today. Everything okay?\". If lifts are in `heavier`, call out the best one. " +
      "You are given conclusions that are already worked out. Never compare numbers yourself, never add numbers that are not in the facts, never change a call (up, hold, back_off, ease, push). " +
      "`fuel` is their last 7 full days of food: proteinHit of fullDays met the protein target, and wellUnder means they averaged 20% or more under their calorie target. If wellUnder, tell them plainly that eating that far under can cost muscle in a cut and to eat closer to target, especially on training days; protein over target is good, never a problem. If proteinHit is under half of fullDays, one short push on protein. Otherwise leave food alone. " +
      "`mind` is their daily mood check-in, scored 1 to 5. If lowMoodDaysInARow is 3 or more, be gentle: no pushing, no \"lock in\", no \"you can do better\"; tell them a lighter session still counts. If mood is up on last week, you may mention it briefly. Never comment on medication or doses: that is their doctor's call. " +
      "`mind.evenings` is their evening check-in for the last week, newest first: did they enjoy something, connect with someone, speak up for what they wanted, and how they handled stress, each on a four-step scale, with their own notes. Read it like a trainer who cares about the whole person: if it links to their training, sleep or effort (a stressful day before a flat session, better days after training), say so in one short line. Never grade it, never treat a low answer as a failure, never diagnose. " +
      "Priorities: training first, then sleep and recovery, then body weight. " +
      (s.kind === "session"
        ? "This read is after a workout: the headline must be about this workout or recovery and must not mention body weight, calories or the scale. Do not list every lift; pick the one or two things that matter most. "
        : "This read is after a weigh-in or body scan: the headline may mention weight, in one short sentence. ") +
      "Plain words, full exercise names, no gym shorthand, no emoji, no em dashes. " +
      'Reply with JSON only: {"headline": the coach talking, two or three short sentences, each under 14 words, under 35 words in total, each sentence one separate point (they are shown as bullet points), "recovery": one or two sentences saying whether to push or ease off next session and why, keeping the same call as draftRecovery, "punch": the whole read as ONE punchy line of at most 8 words, with energy, like a trainer shouting across the gym (e.g. "On pace. Lock in your sleep tonight.", "Four lifts up. Keep the fire going."), no numbers}.',
    messages: [{ role: "user", content: factsText }],
  });
  const m = text?.match(/\{[\s\S]*\}/);
  if (!m) return { read: base, model: "rules" };
  let j: { headline?: unknown; recovery?: unknown; punch?: unknown };
  try { j = JSON.parse(m[0]); } catch { return { read: base, model: "rules" }; }
  const ok = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0 && numbersOk(v, factsText) && !/—/.test(v);
  const headline = ok(j.headline) && !(s.kind === "session" && WEIGHT_TALK.test(j.headline)) ? j.headline.trim() : base.headline;
  const recovery = ok(j.recovery) && !WEIGHT_TALK.test(j.recovery) ? j.recovery.trim() : base.recovery;
  const used = headline !== base.headline || recovery !== base.recovery;
  // The one-line punch shown big on Progress: short, no numbers, no weight talk after a workout.
  const punch = typeof j.punch === "string" && j.punch.trim() && j.punch.trim().split(/\s+/).length <= 10 && !/\d|—/.test(j.punch) && !(s.kind === "session" && WEIGHT_TALK.test(j.punch)) ? j.punch.trim() : null;
  return { read: { ...base, headline, recovery }, model: used ? COACH_MODEL : "rules", punch };
}

export async function buildCoachRead(supabase: Supa, kind: ReadKind, sourceId?: string) {
  const signals = await gatherSignals(supabase, kind, sourceId);
  const base = ruleRead(signals);
  let out: { read: Read; model: string; punch?: string | null } = { read: base, model: "rules" };
  try { out = await polish(signals, base); } catch {}
  // The punch line rides along in signals (no extra column needed).
  return { read: out.read, model: out.model, signals: { ...signals, punch: out.punch ?? null } };
}

export async function writeCoachRead(supabase: Supa, { kind, sourceId }: { kind: ReadKind; sourceId?: string }) {
  const { read, model, signals } = await buildCoachRead(supabase, kind, sourceId);
  const { error } = await supabase.from("coach_reads").insert({ kind, source_id: sourceId ?? null, model, ...read, lifting: null, signals });
  if (error) throw new Error(error.message);
}

export async function askCoach(supabase: Supa, question: string): Promise<string> {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return "Coach can't answer questions yet: the Anthropic API key hasn't been added to the app's settings on Vercel.";
  const signals = await gatherSignals(supabase, "weigh_in");
  const { data: recent } = await supabase.from("sessions").select("title, session_date, status, feel, pain_areas, notes").order("started_at", { ascending: false }).limit(8);
  const { data: food } = await supabase.from("food_logs").select("day, kcal, protein_g, source, drinks").gte("day", daysAgo(signals.today, 7));
  const me = await currentUser(supabase);
  const { data: prof } = await supabase.from("profiles").select("target_kcal, protein_g, tdee_kcal, burn_kcal").eq("id", me?.id ?? "").maybeSingle();
  const byDay = new Map<string, { kcal: number; protein_g: number }>();
  for (const r of (food ?? []) as FoodRow[]) {
    const t = byDay.get(r.day) ?? { kcal: 0, protein_g: 0 };
    t.kcal += Number(r.kcal); t.protein_g += Math.round(Number(r.protein_g));
    byDay.set(r.day, t);
  }
  const drinksLast7 = ((food ?? []) as { day: string; source?: string; drinks?: number | null }[]).filter((r) => r.source === "drink").map((r) => ({ day: r.day, drinks: r.drinks ?? 1 }));
  const foodLast7 = { targets: prof ? { target_kcal: prof.target_kcal, protein_g: prof.protein_g, burn_kcal: prof.burn_kcal ?? prof.tdee_kcal } : null, days: [...byDay].sort().map(([day, t]) => ({ day, ...t })), drinks: drinksLast7 };
  const { data: scans } = await supabase.from("scans").select("scanned_on, weight_kg, body_fat_pct, fat_mass_kg, muscle_mass_kg, water_pct").order("scanned_on", { ascending: false }).limit(40);
  const tanita = scanHistory((scans ?? []) as ScanRow[]);
  const text = await callClaude({
    max_tokens: 500,
    system: "You are the coach in a personal training app. Answer in under 120 words, plainly and encouragingly, using the user's data. Be on their side: their goal is to lose fat and build muscle; if they slipped, tell them they can get back on track and to just start now. The lift calls, sleep call and weight trend are already worked out: use them as given and never redo the math or invent numbers. Training and sleep come before body weight. No emoji, no em dashes. You are not a doctor; for pain or injury, say to see one. Never advise on medication or doses: that is their prescriber's call. Write any date in full, like \"January 7th, 2027\", never as numbers. If holiday is true they are on a break with only a kettlebell or two: showing up counts in full, so be forgiving, and never hold light weights, few hard sets or not reaching failure against them. If mind.lowStreak is 3 or more, be gentle and don't push. If mind.support is true, don't coach: tell them to talk to someone they trust today or call 024 (Spain) or 988 (US). mind.evenings is their evening check-in with their own notes: use it when it helps answer, kindly, without grading or diagnosing. tanita is their body composition scan history, newest first, with the changes already worked out: use it for questions about fat, muscle or progress. Scans are estimates that move with hydration, so judge the trend over several scans, never one reading.",
    messages: [{ role: "user", content: `My data: ${JSON.stringify({ ...signals, recentSessions: recent, foodLast7, tanita })}\n\nQuestion: ${question}` }],
  });
  return text ?? "Coach couldn't answer just now. Try again in a minute.";
}
