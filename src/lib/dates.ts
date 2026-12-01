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

/** "Thu Oct 1" */
export const fmtDay = (iso: string) => fmt(iso, { weekday: "short", month: "short", day: "numeric" });
/** "Oct 1" */
export const fmtShort = (iso: string) => fmt(iso, { month: "short", day: "numeric" });
/** "Thursday, Oct 1" */
export const fmtLong = (iso: string) => fmt(iso, { weekday: "long", month: "short", day: "numeric" });
/** "Thu" */
export const fmtDow = (iso: string) => fmt(iso, { weekday: "short" });
/** "Oct" */
export const fmtMonth = (iso: string) => fmt(iso, { month: "short" });

/** Day-month-year with dashes, e.g. 29-11-2026. */
export const fmtDMY = (iso: string) => `${iso.slice(8, 10)}-${iso.slice(5, 7)}-${iso.slice(0, 4)}`;
/** Rewrites any YYYY-MM-DD inside a piece of text as DD-MM-YYYY (older Coach reads stored raw dates). */
export const dmyText = (text: string) => text.replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, "$3-$2-$1");
