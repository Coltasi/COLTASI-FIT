/**
 * Not lifting today, from Train: a planned rest day, another sport (e.g. mountain biking), or a skip with a reason.
 * The rotation never moves: the same workout stays next.
 */
export const SKIP_DAY_REASONS = ["rest", "sport", "sick", "sore", "tired", "time", "travel", "other"] as const;
export type SkipDayReason = (typeof SKIP_DAY_REASONS)[number];
export const SKIP_DAY_LABEL: Record<SkipDayReason, string> = {
  rest: "Rest day",
  sport: "Other sport",
  sick: "Sick",
  sore: "Sore or pain",
  tired: "Tired / slept badly",
  time: "No time",
  travel: "Travel",
  other: "Other",
};
/** Rest days and other sports are planned, not missed: the Coach never counts them as skips. */
export const isPlanned = (r: SkipDayReason) => r === "rest" || r === "sport";
/** Short status line, e.g. "Rest day", "Other sport", "Skipped today · Sick". */
export const dayOffStatus = (r: SkipDayReason) => (isPlanned(r) ? SKIP_DAY_LABEL[r] : `Skipped today · ${SKIP_DAY_LABEL[r]}`);
export type DayOff = { date: string; day: string | null; reason: SkipDayReason; note: string | null };
export const isSkipReason = (v: unknown): v is SkipDayReason => typeof v === "string" && (SKIP_DAY_REASONS as readonly string[]).includes(v);
