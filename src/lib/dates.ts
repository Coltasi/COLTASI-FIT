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

/** Month-day-year with dashes, e.g. 11-29-2026. The one date format used across the app. */
export const fmtMDY = (iso: string) => `${iso.slice(5, 7)}-${iso.slice(8, 10)}-${iso.slice(0, 4)}`;
/** "Thu 11-29-2026" */
export const fmtDay = (iso: string) => `${fmt(iso, { weekday: "short" })} ${fmtMDY(iso)}`;
/** "11-29-2026" */
export const fmtShort = (iso: string) => fmtMDY(iso);
/** "Thursday, 11-29-2026" */
export const fmtLong = (iso: string) => `${fmt(iso, { weekday: "long" })}, ${fmtMDY(iso)}`;
/** "Thu" */
export const fmtDow = (iso: string) => fmt(iso, { weekday: "short" });
/** "Oct" (chart month labels only) */
export const fmtMonth = (iso: string) => fmt(iso, { month: "short" });

/** Rewrites any YYYY-MM-DD inside a piece of text as MM-DD-YYYY (Coach reads store raw dates). */
export const mdyText = (text: string) => text.replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, "$2-$3-$1");

/** "December 12th, 2026": the Today header and the break notice on Train. */
export function fmtHeaderDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const month = new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", { month: "long", timeZone: "UTC" });
  const suffix = d >= 11 && d <= 13 ? "th" : (["th", "st", "nd", "rd"][d % 10] ?? "th");
  return `${month} ${d}${suffix}, ${y}`;
}
