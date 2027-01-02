import { sleepSignal, type Night } from "@/lib/coach-signals";
import { STEP_GOAL } from "@/lib/rules";

/** What the check-in screens say above the chart. Pure, so every line can be tested. */
export type Call = { eyebrow: string; title: string; line: string };

const weekday = (iso: string) => new Intl.DateTimeFormat("en-US", { weekday: "long", timeZone: "UTC" }).format(new Date(`${iso}T12:00:00Z`));
export const dayName = weekday;
export function hm(hours: number): string {
  const m = Math.round(hours * 60);
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`;
}
const back = (iso: string, n: number) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
};

/** Morning opens on last night against the nights before it. */
export function morningOpen(nights: Night[], today: string): Call {
  const last = nights.find((n) => n.night_of === back(today, 1));
  if (!last) return { eyebrow: weekday(today), title: "Good morning", line: "Last night's sleep isn't in yet." };
  const prior = nights.filter((n) => n.night_of < last.night_of && n.night_of >= back(today, 8));
  const base = { eyebrow: "Last night", title: hm(last.hours) };
  if (prior.length < 3) return { ...base, line: "Asleep" };
  const diff = Math.round((last.hours - prior.reduce((s, n) => s + n.hours, 0) / prior.length) * 60);
  if (Math.abs(diff) < 15) return { ...base, line: "About your usual" };
  const a = Math.abs(diff);
  return { ...base, line: `${a >= 60 ? `${Math.floor(a / 60)}h ` : ""}${a % 60}m ${diff < 0 ? "less" : "more"} than your usual` };
}

/** "other" is life, not the body: a bad night with a sick child, travel, a rough week. */
export type Body = "good" | "sore" | "sick" | "other";

/** Morning ends on one call for the day. Uses the Coach's own sleep rule, so the two never disagree. */
export function morningCall(o: { nights: Night[]; today: string; wake: string | null; body: Body; mood: number; support?: boolean }): Call {
  const eyebrow = weekday(o.today), night = back(o.today, 1);
  if (o.support) return { eyebrow, title: "Be kind to yourself", line: "Today can be small. Talk to someone you trust." };
  if (o.body === "sick") return { eyebrow, title: "Rest today", line: "Missed days don't count against you when you're sick." };
  const s = sleepSignal(o.nights.map((n) => (n.night_of === night && o.wake ? { ...n, wake_feeling: o.wake } : n)), o.today);
  const short = !!s.lastNight && s.lastNight.hours < 6;
  const badWake = ["groggy", "tired", "exhausted"].includes(o.wake ?? "");
  const why = short ? "Short night." : s.last3.under6 >= 2 ? "Short nights lately." : badWake ? "You woke up flat." : s.call === "ease" ? "Broken sleep." : null;
  if (o.body === "sore") return { eyebrow, title: "Go easy today", line: `${why ? `${why} ` : ""}Train around what hurts, or rest.` };
  if (o.body === "other") return { eyebrow, title: "Go easy today", line: `${why ? `${why} ` : ""}You've got a lot going on. Rest counts.` };
  if (s.call === "ease" || badWake) return { eyebrow, title: "Go easy today", line: `${why} Keep it light, or rest.` };
  if (s.call === "push" && o.mood >= 3) return { eyebrow, title: "Good to push", line: "You slept well and woke up ready." };
  return { eyebrow, title: "Train as planned", line: o.mood <= 2 ? "Low mood today. Just showing up is enough." : "Nothing in the way today." };
}

export type DayFacts = { day: string; steps: number | null; trained: string | null };

/** Days in a row over the step goal, ending on `day`. */
export function stepStreak(steps: Map<string, number | null>, day: string): number {
  let n = 0;
  while ((steps.get(back(day, n)) ?? 0) >= STEP_GOAL) n++;
  return n;
}

/** Evening opens on the best true thing about the day, or says plainly that it was quiet. */
export function eveningOpen(o: { day: string; steps: number | null; streak: number; trained: string | null; proteinHit: boolean }): Call {
  const eyebrow = weekday(o.day);
  const steps = o.steps != null ? `${o.steps.toLocaleString("en-US")} steps` : null;
  if (o.trained) return { eyebrow, title: "Workout done", line: [o.trained, steps].filter(Boolean).join(", ") };
  if (o.streak >= 3) return { eyebrow, title: `${o.streak} in a row`, line: `Days over ${STEP_GOAL.toLocaleString("en-US")} steps` };
  if ((o.steps ?? 0) >= STEP_GOAL) return { eyebrow, title: "Steps done", line: steps! };
  if (o.proteinHit) return { eyebrow, title: "Protein hit", line: steps ? `And ${steps}` : "That's what keeps your muscle." };
  return { eyebrow, title: "Quiet day", line: `${steps ? `${steps}. ` : ""}One day doesn't change your week.` };
}

export type Evening = { enjoyed: number; connected: number; spoke_up: number; stress: number };
export function eveningCall(day: string, a: Evening): Call {
  const eyebrow = weekday(day);
  const win = a.spoke_up >= 3 ? "you spoke up for what you wanted" : a.connected >= 3 ? "you connected with someone" : a.enjoyed >= 3 ? "you enjoyed something" : null;
  if (a.stress <= 2) return { eyebrow, title: "Sleep first tonight", line: win ? `Stress got to you, but ${win}.` : "Rough one. Tomorrow starts clean." };
  if ((a.enjoyed + a.connected + a.spoke_up + a.stress) / 4 >= 3.5) return { eyebrow, title: "That was a good day", line: `You handled the stress${win ? ` and ${win}` : ""}.` };
  return { eyebrow, title: "Day done", line: win ? `You handled the stress and ${win}.` : "You kept the stress in hand. That counts." };
}

/** The average of whatever's been answered so far, 1 to 4: today's dot moves as you go. */
export function eveningScore(r: Partial<Record<keyof Evening, number | null>> | null | undefined): number | null {
  const v = [r?.enjoyed, r?.connected, r?.spoke_up, r?.stress].filter((x): x is number => x != null);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}
