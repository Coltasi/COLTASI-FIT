// COPY of src/lib/dates.ts, made by npm run sync:email. Don't edit it here.
/** YYYY-MM-DD for "now" in the given time zone. */
export function todayIn(tz: string, d = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

export function addDays(iso: string, n: number): string {
  const d = new Date(iso + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Monday of the week containing iso. */
export function mondayOf(iso: string): string {
  const d = new Date(iso + "T12:00:00Z");
  const dow = (d.getUTCDay() + 6) % 7; // Mon=0
  return addDays(iso, -dow);
}

/** Sunday that starts the week containing iso. Weeks run Sunday to Saturday everywhere. */
export function weekStartOf(iso: string): string {
  return addDays(iso, -new Date(iso + "T12:00:00Z").getUTCDay());
}

export function daysBetween(a: string, b: string): number {
  return Math.round((new Date(b + "T12:00:00Z").getTime() - new Date(a + "T12:00:00Z").getTime()) / 86400000);
}

const fmt = (iso: string, o: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-US", { timeZone: "UTC", ...o }).format(new Date(iso + "T12:00:00Z"));

const ordinal = (n: number) => `${n}${n >= 11 && n <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;

/** "January 7th, 2027". The one date format used across the app: dates are always written out, never 01-07-2027. */
export const fmtDate = (iso: string) => `${fmt(iso, { month: "long" })} ${ordinal(Number(iso.slice(8, 10)))}, ${iso.slice(0, 4)}`;
/** "Thu, January 7th, 2027" */
export const fmtDay = (iso: string) => `${fmt(iso, { weekday: "short" })}, ${fmtDate(iso)}`;
/** "Thursday, January 7th, 2027" */
export const fmtLong = (iso: string) => `${fmt(iso, { weekday: "long" })}, ${fmtDate(iso)}`;
/** "Jan 7th": only for labels under a chart, where the full date can't fit. */
export const fmtTick = (iso: string) => `${fmtMonth(iso)} ${ordinal(Number(iso.slice(8, 10)))}`;
/** "Thu" */
export const fmtDow = (iso: string) => fmt(iso, { weekday: "short" });
/** "Oct" (chart month labels only) */
export const fmtMonth = (iso: string) => fmt(iso, { month: "short" });

/** Writes out any 2027-01-07 or 01-07-2027 inside a piece of text (Coach answers, and reads saved before dates were written out). */
export const writeDates = (text: string) => text
  .replace(/\b(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])\b/g, (iso) => fmtDate(iso))
  .replace(/\b(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])-(\d{4})\b/g, (_, m, d, y) => fmtDate(`${y}-${m}-${d}`));
