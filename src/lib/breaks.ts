/**
 * Holiday mode. A break is a date range you enter yourself, with a workouts-per-week target.
 * While one is active the app suggests the two holiday kettlebell workouts (alternating),
 * and leaves the calorie and protein targets as they are.
 */
import type { Supa, ProgramDay } from "./data";
import { addDays } from "./dates";

export type Break = { id: string; name: string | null; start_date: string; end_date: string; workouts_per_week: number; /** The bells you have with you. */ kettlebells_kg: number[] };

const COLUMNS = "id, name, start_date, end_date, workouts_per_week, kettlebells_kg";

export async function getBreaks(supabase: Supa): Promise<Break[]> {
  const { data } = await supabase.from("breaks").select(COLUMNS).order("start_date");
  return (data ?? []) as Break[];
}

export function activeBreak(breaks: Break[], today: string): Break | null {
  return breaks.find((b) => b.start_date <= today && today <= b.end_date) ?? null;
}

/**
 * A holiday workout: a kettlebell session on a break, done with whatever bells you have. It counts for showing up,
 * so it's never measured against gym weights, and gym days are never measured against it.
 */
export function isHolidayWorkout(kind: string | null | undefined, date: string, breaks: Break[]): boolean {
  return kind === "kettlebell" && activeBreak(breaks, date) != null;
}

export async function getActiveBreak(supabase: Supa, today: string): Promise<Break | null> {
  const { data } = await supabase.from("breaks").select(COLUMNS)
    .lte("start_date", today).gte("end_date", today).order("start_date").limit(1);
  return ((data ?? [])[0] as Break | undefined) ?? null;
}

export function breakLabel(b: Break): string {
  return b.name?.trim() || "Holiday";
}

/** Sunday-first week, matching the week strip on Today. */
export function weekStart(today: string): string {
  return addDays(today, -new Date(today + "T12:00:00Z").getUTCDay());
}

/** The holiday workout to suggest next: whichever of A/B you did least recently. */
export function nextHolidayDay(program: ProgramDay[], lastHolidayDayId: string | null): ProgramDay | null {
  const days = program.filter((d) => d.program === "holiday").sort((a, b) => a.day_order - b.day_order);
  if (!days.length) return null;
  const i = days.findIndex((d) => d.id === lastHolidayDayId);
  return i === -1 ? days[0] : days[(i + 1) % days.length];
}

/** A break starting within this many days gets a heads-up on Train. */
const SOON_DAYS = 3;

export function upcomingBreak(breaks: Break[], today: string): Break | null {
  return breaks.find((b) => b.start_date > today && b.start_date <= addDays(today, SOON_DAYS)) ?? null;
}

/**
 * The workouts still to do this week (Sunday to Saturday) around a break, in order: Split days before it,
 * holiday workouts during it (alternating from the next one due), Split days after it.
 */
export function weekAroundBreak(b: Break, o: {
  today: string; program: ProgramDay[]; rotation: ProgramDay[]; nextHoliday: ProgramDay | null;
  /** Most workouts a normal week holds. */
  cap: number;
  /** Workouts finished this week, and how many of them were inside the break. */
  done: number; breakDone: number; doneToday: boolean;
}): ProgramDay[] {
  const sunday = weekStart(o.today);
  const from = o.doneToday ? addDays(o.today, 1) : o.today;
  const days = Array.from({ length: 7 }, (_, i) => addDays(sunday, i)).filter((d) => d >= from);
  const daysBefore = days.filter((d) => d < b.start_date).length;
  const daysAfter = days.filter((d) => d > b.end_date).length;
  const room = Math.max(0, o.cap - o.done);

  const before = Math.min(room, daysBefore);
  const during = Math.min(days.length - daysBefore - daysAfter, Math.max(0, b.workouts_per_week - o.breakDone));
  const after = Math.min(daysAfter, Math.max(0, room - before - during));

  const holiday: ProgramDay[] = [];
  for (let d = o.nextHoliday; d && holiday.length < during; d = nextHolidayDay(o.program, d.id)) holiday.push(d);
  return [...o.rotation.slice(0, before), ...holiday, ...o.rotation.slice(before, before + after)];
}
