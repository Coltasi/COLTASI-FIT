import type { Supa } from "@/lib/data";
import { addDays } from "@/lib/dates";

/** The six 1–10 scales on the daily check-in, with the words at each end. `goodHigh` says which end is good. */
export const SCALES = [
  { k: "mood", l: "Mood", lo: "Low", hi: "Great", goodHigh: true, line: 6 },
  { k: "energy", l: "Energy", lo: "Drained", hi: "Wired", goodHigh: true, line: 6 },
  { k: "anxiety", l: "Anxiety", lo: "Calm", hi: "Very anxious", goodHigh: false, line: 4 },
  { k: "depression", l: "Low mood / depression", lo: "None", hi: "Severe", goodHigh: false, line: 4 },
  { k: "appetite", l: "Appetite", lo: "None", hi: "Ravenous", goodHigh: true, line: 5 },
  { k: "sex_drive", l: "Sex drive", lo: "None", hi: "High", goodHigh: true, line: 5 },
] as const;
export type ScaleKey = (typeof SCALES)[number]["k"];

/**
 * Green or red, same rule everywhere in Mind: mood and energy 6+, appetite and sex drive 5+,
 * anxiety and low mood 4 or under count as good.
 */
export function isGood(k: ScaleKey, v: number): boolean {
  const s = SCALES.find((x) => x.k === k)!;
  return s.goodHigh ? v >= s.line : v <= s.line;
}
export const TONE = {
  good: { fg: "var(--jade)", bg: "var(--tint-jade)", onNavy: "#7fd6b8" },
  bad: { fg: "var(--crimson)", bg: "var(--tint-crimson)", onNavy: "#f5a08f" },
} as const;
export const tone = (k: ScaleKey, v: number) => (isGood(k, v) ? TONE.good : TONE.bad);

export const SIDE_EFFECTS = ["Insomnia", "Irritability", "Decreased appetite", "Headache", "Constipation", "Dry mouth", "Sweating", "Racing heart", "Nausea"];

export const TIMINGS = [
  { v: "morning", l: "Morning" }, { v: "midday", l: "Midday" }, { v: "evening", l: "Evening" },
  { v: "training", l: "Around training" }, { v: "any", l: "Any time" },
] as const;
export type Timing = (typeof TIMINGS)[number]["v"];
export const TIMING_LABEL: Record<string, string> = Object.fromEntries(TIMINGS.map((t) => [t.v, t.l]));

export type CheckInRow = {
  day: string; mood: number; energy: number; anxiety: number; depression: number; appetite: number; sex_drive: number | null;
  breathwork: boolean; journaling: boolean; side_effects: string[]; notes: string | null;
  sick?: boolean; pain_areas?: string[]; body_note?: string | null;
};
export type StackItem = {
  id: string; name: string; kind: "medication" | "supplement"; dose: number | null; unit: string | null;
  timing: string | null; started_on: string; stopped_on: string | null;
};

export const doseText = (i: { dose: number | string | null; unit: string | null }) =>
  i.dose == null ? (i.unit ?? "") : `${Number(i.dose)}${i.unit ? ` ${i.unit}` : ""}`;

/**
 * Words in a note that mean the person may be thinking about harming themselves. A match shows a support
 * card instead of anything upbeat. Kept broad on purpose: a false positive costs one gentle card.
 */
const CRISIS = /suicid|kill (my|him|her)self|end (it|my life)|self[- ]?harm|hurt(ing)? myself|don'?t want to (be here|live|wake up)|better off without me|no reason to live/i;
export const needsSupport = (c: Pick<CheckInRow, "notes" | "depression"> | null | undefined) =>
  !!c && ((c.notes != null && CRISIS.test(c.notes)) || c.depression >= 9);

/** A rough day: mood 4 or under, or low mood 7 or over. */
export const lowDay = (c: Pick<CheckInRow, "mood" | "depression">) => c.mood <= 4 || c.depression >= 7;

/** The evening check-in: four taps, no typing. Three yes/no questions and one three-way. */
export const EVENING_YN = [
  { k: "enjoyed", q: "Enjoyed something today?" },
  { k: "connected", q: "Real connection with someone?" },
  { k: "spoke_up", q: "Spoke up for what you wanted?" },
] as const;
export type EveningYN = (typeof EVENING_YN)[number]["k"];
export const STRESS = [
  { v: "badly", l: "Badly" }, { v: "ok", l: "OK" }, { v: "well", l: "Well" },
] as const;
export type Stress = (typeof STRESS)[number]["v"];
export type EveningRow = { day: string; enjoyed: boolean | null; connected: boolean | null; spoke_up: boolean | null; stress: Stress | null };

/** What the Coach knows from Mind. Scores only: private notes and medication names never leave the app this way. */
export type MindSignal = {
  checkIns7: number;
  moodAvg7: number | null; moodAvgPrev7: number | null;
  energyAvg7: number | null; anxietyAvg7: number | null;
  /** Consecutive most recent check-ins that were rough days. */
  lowStreak: number;
  /** The latest check-in (today or yesterday) asks for support rather than coaching. */
  support: boolean;
  /** Supplements started in the last 3 weeks (creatine shifts water weight; the Coach warns about the scale). */
  newSupplements: { name: string; since: string; creatine: boolean }[];
  /** Evening check-ins in the last 7 days: how many logged, and how many yeses / bad-stress days. */
  evening: { logged: number; enjoyed: number; connected: number; spokeUp: number; stressBadly: number } | null;
};

const avg = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : null);

export async function mindSignal(supabase: Supa, today: string): Promise<MindSignal | null> {
  const [{ data: rows }, { data: items }, { data: eves }] = await Promise.all([
    supabase.from("mind_checkins").select("day, mood, energy, anxiety, depression, notes").gte("day", addDays(today, -13)).lte("day", today).order("day", { ascending: false }),
    supabase.from("stack_items").select("name, kind, started_on, stopped_on").eq("kind", "supplement").gte("started_on", addDays(today, -21)).is("stopped_on", null),
    // Fails soft: if the evening table isn't there yet, the Coach just doesn't see it.
    supabase.from("mind_evenings").select("day, enjoyed, connected, spoke_up, stress").gt("day", addDays(today, -7)).lte("day", today),
  ]);
  const ev = (eves ?? []) as EveningRow[];
  const evening = ev.length ? {
    logged: ev.length,
    enjoyed: ev.filter((e) => e.enjoyed).length,
    connected: ev.filter((e) => e.connected).length,
    spokeUp: ev.filter((e) => e.spoke_up).length,
    stressBadly: ev.filter((e) => e.stress === "badly").length,
  } : null;
  const cs = (rows ?? []) as (Pick<CheckInRow, "day" | "mood" | "energy" | "anxiety" | "depression" | "notes">)[];
  const newSupplements = ((items ?? []) as { name: string; started_on: string }[])
    .map((i) => ({ name: i.name, since: i.started_on, creatine: /creatin/i.test(i.name) }));
  if (!cs.length && !newSupplements.length && !evening) return null;
  const wk = cs.filter((c) => c.day > addDays(today, -7));
  const prev = cs.filter((c) => c.day <= addDays(today, -7));
  let lowStreak = 0;
  for (const c of cs) { if (lowDay(c)) lowStreak++; else break; }
  const latest = cs[0];
  return {
    checkIns7: wk.length,
    moodAvg7: avg(wk.map((c) => c.mood)), moodAvgPrev7: avg(prev.map((c) => c.mood)),
    energyAvg7: avg(wk.map((c) => c.energy)), anxietyAvg7: avg(wk.map((c) => c.anxiety)),
    lowStreak,
    support: !!latest && latest.day >= addDays(today, -1) && needsSupport(latest),
    newSupplements,
    evening,
  };
}
