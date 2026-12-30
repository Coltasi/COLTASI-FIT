// COPY of src/lib/trend.ts, made by npm run sync:email. Don't edit it here.
/** Trends over time, with no database or framework in the way: the app and the weekly email use the same ones. */
import { daysBetween } from "./dates.ts";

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
