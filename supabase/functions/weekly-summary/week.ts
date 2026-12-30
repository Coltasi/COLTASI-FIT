/**
 * The weekly email's numbers, worked out from plain rows. No database and no sending here, so it can be tested.
 * The verdict, the focus, the habits and the score come from the same rules as the app (./shared).
 */
import { addDays, fmtDow } from "./shared/dates.ts";
import { focusOf, onTrackFrom, type Goal, type ScanRow } from "./shared/on-track.ts";
import { analyzePlate, type PlateRow } from "./shared/plate.ts";
import { SLEEP_GOAL_H } from "./shared/rules.ts";
import { scoreSummary } from "./shared/score.ts";

type N = number | string;
export type SetRow = { weight_kg: N | null; reps: N | null; done: boolean; effort: string | null };
export type ExRow = { session_id: string; exercise_id: string; name: string; skipped_reason: string | null; owed_cleared: boolean | null; sets: SetRow[] };
export type Raw = {
  /** Done sessions from the last 90 days, today's included. */
  sessions: { id: string; kind: string; title: string | null; session_date: string }[];
  exercises: ExRow[];
  sleep: { night_of: string; hours: N }[];
  steps: { day: string; steps: number }[];
  food: PlateRow[];
  scans: ScanRow[];
  weighIns: string[];
  mind: { day: string; mood: number; energy: number; anxiety: number; sick?: boolean | null }[];
  evenings: { day: string; enjoyed: number | null; connected: number | null; spoke_up: number | null; stress: number | null }[];
  sickDays: string[];
  breaks: { start_date: string; end_date: string; workouts_per_week: number }[];
  goal: Goal;
  kcalTarget: number | null;
  proteinTarget: number | null;
};

const r1 = (n: number) => Math.round(n * 10) / 10;
const mean = (a: number[]) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : null);

type Top = { kind: "kg" | "reps"; value: number; label: string };
// Same as src/lib/load.ts: on these the kg is machine help, so less is harder.
const isAssisted = (name: string) => /negative pull|assisted (pull|dip)/i.test(name);
function topOf(sets: SetRow[], assisted: boolean): Top | null {
  const done = sets.filter((s) => s.done);
  if (!done.length) return null;
  const kg = done.filter((s) => s.weight_kg != null).map((s) => Number(s.weight_kg));
  if (assisted && kg.length) return { kind: "kg", value: -Math.min(...kg), label: `${r1(Math.min(...kg))} kg help` };
  const max = Math.max(0, ...kg);
  if (max > 0) return { kind: "kg", value: max, label: `${r1(max)} kg` };
  const reps = Math.max(...done.map((s) => Number(s.reps ?? 0)));
  return { kind: "reps", value: reps, label: `${reps} reps` };
}

/** The last seven finished days before `today`, the same days the app shows. */
export function buildWeek(d: Raw, today: string) {
  const from = addDays(today, -7), to = addDays(today, -1);
  const inWeek = (day: string) => day >= from && day <= to;
  const onBreak = (day: string) => d.breaks.some((b) => b.start_date <= day && day <= b.end_date);
  const past = <T>(rows: T[], day: (r: T) => string) => rows.filter((r) => day(r) < today);

  const session = new Map(d.sessions.map((s) => [s.id, s]));
  const dateOf = (e: ExRow) => session.get(e.session_id)?.session_date ?? "";
  const summary = scoreSummary({
    sessions: past(d.sessions, (s) => s.session_date).map((s) => s.session_date),
    hardSets: past(d.exercises, dateOf).flatMap((e) => e.sets.filter((s) => s.done && (s.effort === "hard" || s.effort === "failed")).map(() => dateOf(e))),
    sleep: past(d.sleep, (s) => s.night_of).map((s) => ({ day: s.night_of, hours: Number(s.hours) })),
    food: past(d.food, (f) => f.day).map((f) => ({ day: f.day, kcal: Number(f.kcal), protein: Number(f.protein_g ?? 0) })),
    steps: past(d.steps, (s) => s.day).map((s) => ({ day: s.day, steps: Number(s.steps) })),
    sickDays: d.sickDays, breaks: d.breaks, kcalTarget: d.kcalTarget ?? 2500, proteinTarget: d.proteinTarget ?? 180,
  }, today);

  const track = onTrackFrom(d.scans, today, d.goal);
  const focus = focusOf(summary.rows, track, {
    onBreak: onBreak(today), sick: !!d.mind.find((m) => m.day === today)?.sick, trainedToday: d.sessions.some((s) => s.session_date === today),
  });

  // Lifts: this week's latest top set against the most recent one before it. Holiday bells are never compared with gym weights.
  const lifts = new Map<string, { name: string; entries: { date: string; top: Top }[] }>();
  for (const e of d.exercises) {
    const s = session.get(e.session_id), top = topOf(e.sets, isAssisted(e.name));
    if (!s || !top || s.session_date > to || (s.kind === "kettlebell" && onBreak(s.session_date))) continue;
    const rec = lifts.get(e.exercise_id) ?? { name: e.name, entries: [] };
    rec.entries.push({ date: s.session_date, top });
    lifts.set(e.exercise_id, rec);
  }
  const moves: { name: string; from: string; to: string; delta: number }[] = [];
  for (const { name, entries } of lifts.values()) {
    entries.sort((a, b) => (a.date < b.date ? -1 : 1));
    const latest = entries.at(-1)!;
    const before = entries.filter((x) => x.date < from).at(-1);
    if (latest.date < from || !before || before.top.kind !== latest.top.kind || before.top.value === latest.top.value) continue;
    moves.push({ name, from: before.top.label, to: latest.top.label, delta: latest.top.value - before.top.value });
  }
  const ups = moves.filter((m) => m.delta > 0).sort((a, b) => b.delta - a.delta);
  const downs = moves.filter((m) => m.delta < 0).sort((a, b) => a.delta - b.delta);
  const owed = [...new Set(d.exercises.filter((e) => e.skipped_reason && !e.owed_cleared && inWeek(dateOf(e))).map((e) => e.name))];

  const nights = Array.from({ length: 7 }, (_, i) => {
    const day = addDays(from, i), n = d.sleep.find((s) => s.night_of === day);
    return { day: fmtDow(day), hours: n ? r1(Number(n.hours)) : null, ok: n ? Number(n.hours) >= SLEEP_GOAL_H : null };
  });

  // Mood is stored 1 to 10 and shown out of 5, the same as the app. Medication and notes never go in the email.
  const checks = d.mind.filter((m) => inWeek(m.day)), prev = d.mind.filter((m) => m.day < from && m.day >= addDays(from, -7));
  const five = (rows: typeof checks, k: "mood" | "energy" | "anxiety") => { const v = mean(rows.map((m) => m[k])); return v == null ? null : r1(v / 2); };
  const mind = checks.length
    ? (["mood", "energy", "anxiety"] as const).map((k) => ({ label: k[0].toUpperCase() + k.slice(1), now: five(checks, k)!, before: five(prev, k) }))
    : null;
  const eves = d.evenings.filter((e) => inWeek(e.day));
  const good = (k: "enjoyed" | "connected" | "spoke_up" | "stress") => eves.filter((e) => (e[k] ?? 0) >= 3).length;
  const evenings = eves.length ? { days: eves.length, enjoyed: good("enjoyed"), connected: good("connected"), spokeUp: good("spoke_up"), stress: good("stress") } : null;

  const plate = analyzePlate(d.food.filter((f) => f.day >= addDays(today, -14) && f.day < today), { today, targetKcal: d.kcalTarget, targetProtein: d.proteinTarget });
  const swap = plate.swaps.find((x) => x.swap);

  // The focus always comes first, in the app's own words. The rest are gaps the focus can't see, never a second opinion on it.
  const todo: { title: string; line: string }[] = [focus];
  if (focus.key !== "rest") {
    if (!onBreak(today) && downs[0]) todo.push({ title: `Win back ${downs[0].name}`, line: `You went from ${downs[0].from} to ${downs[0].to}. Get every rep there before you add weight again.` });
    if (!onBreak(today) && owed.length) todo.push({ title: `Make up ${owed.slice(0, 2).join(" and ")}`, line: `You skipped ${owed.length > 1 ? "them" : "it"} this week.` });
    if (nights.filter((n) => n.hours != null).length < 4) todo.push({ title: "Wear your watch to bed", line: "Most nights are missing, so your sleep can't be judged." });
    if (![...d.weighIns, ...d.scans.map((s) => s.scanned_on)].some((x) => x >= from)) todo.push({ title: "Step on the scale", line: "There's no weigh-in or scan this week." });
  }
  return {
    from, to, track, rows: summary.rows, score: summary.now.hasData ? { total: summary.now.total, change: summary.change } : null,
    todo: todo.slice(0, 3), ups: ups.slice(0, 4), downs: downs.slice(0, 3), nights, mind, evenings,
    swap: swap ? { name: swap.name, swap: swap.swap! } : null,
  };
}
export type Week = ReturnType<typeof buildWeek>;
