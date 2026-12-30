import type { Supa } from "@/lib/data";
import { addDays, daysBetween } from "@/lib/dates";
import { dayTotals, KCAL_PER_KG } from "@/lib/energy";
import { FULL_DAY_KCAL } from "@/lib/rules";
import { fetchAll } from "@/lib/fetch-all";

/** The Garmin burn set against what the scans say happened, so a burn that reads wrong doesn't go unnoticed. */
export type BurnCheck = {
  /** agrees = the scale moved as expected; fat-down = it didn't, but the scans show the fat going; flat / slow = neither did. */
  state: "agrees" | "fat-down" | "flat" | "slow";
  from: string; to: string;
  expectedKg: number; fatLostKg: number; weightLostKg: number;
  /** Creatine started in the last six weeks: its water can hide fat loss. After that it no longer explains a stall. */
  creatine: boolean;
};

type Scan = { scanned_on: string; weight_kg: number; fat_mass_kg: number };

/** Two scans at least this far apart, or normal water swings drown the answer. */
const MIN_DAYS = 21;
const MAX_DAYS = 42;
/** The newest scan can't be older than this. */
const FRESH_DAYS = 14;
/** Share of the days that need both a full food log and a Garmin burn. */
const MIN_COVER = 0.75;
/** Under this much expected loss there's nothing to compare; over this much gap it's more than water. */
const GAP_KG = 1;
const STILL_KG = 0.5;
export const CREATINE_DAYS = 42;

export function burnCheck({ scans, burn, eaten, creatineSince, today }: {
  scans: Scan[]; burn: { day: string; kcal: number }[]; eaten: { day: string; kcal: number }[]; creatineSince: string | null; today: string;
}): BurnCheck | null {
  const sorted = scans.filter((s) => s.scanned_on <= today).sort((a, b) => (a.scanned_on < b.scanned_on ? -1 : 1));
  const end = sorted.at(-1);
  if (!end || daysBetween(end.scanned_on, today) > FRESH_DAYS) return null;
  const start = sorted.filter((s) => { const d = daysBetween(s.scanned_on, end.scanned_on); return d >= MIN_DAYS && d <= MAX_DAYS; }).at(-1);
  if (!start) return null;

  const span = daysBetween(start.scanned_on, end.scanned_on);
  const food = new Map(eaten.map((d) => [d.day, d.kcal]));
  const gaps = burn
    .filter((d) => d.day >= start.scanned_on && d.day < end.scanned_on && (food.get(d.day) ?? 0) >= FULL_DAY_KCAL)
    .map((d) => d.kcal - food.get(d.day)!);
  if (gaps.length < span * MIN_COVER) return null;

  const expectedKg = ((gaps.reduce((a, b) => a + b, 0) / gaps.length) * span) / KCAL_PER_KG;
  const weightLostKg = start.weight_kg - end.weight_kg;
  const fatLostKg = start.fat_mass_kg - end.fat_mass_kg;
  const gap = expectedKg - weightLostKg;
  if (expectedKg < GAP_KG || gap < -GAP_KG) return null;

  const state = gap <= GAP_KG ? "agrees"
    : fatLostKg >= expectedKg / 2 && fatLostKg > weightLostKg ? "fat-down"
    : Math.abs(weightLostKg) < STILL_KG && Math.abs(fatLostKg) < STILL_KG ? "flat" : "slow";
  const since = creatineSince ? daysBetween(creatineSince, today) : null;
  return {
    state, from: start.scanned_on, to: end.scanned_on, expectedKg, fatLostKg, weightLostKg,
    creatine: state !== "agrees" && since != null && since >= 0 && since <= CREATINE_DAYS,
  };
}

/** `synced` is false when no recent Garmin days exist, i.e. the burn was typed in by hand. Fails soft: any error reads as not synced. */
export async function getBurnCheck(supabase: Supa, today: string): Promise<{ synced: boolean; check: BurnCheck | null }> {
  const from = addDays(today, -(FRESH_DAYS + MAX_DAYS));
  try {
    const [garmin, food, scans, creatine] = await Promise.all([
      supabase.from("garmin_days").select("day, kcal_total").gte("day", from).lt("day", today).not("kcal_total", "is", null),
      fetchAll<{ day: string; kcal: number; protein_g: number }>((a, b) =>
        supabase.from("food_logs").select("day, kcal, protein_g").gte("day", from).lt("day", today).order("id").range(a, b)),
      supabase.from("scans").select("scanned_on, weight_kg, fat_mass_kg").gte("scanned_on", from).not("weight_kg", "is", null).not("fat_mass_kg", "is", null),
      supabase.from("stack_items").select("started_on").ilike("name", "%creatin%").is("stopped_on", null).order("started_on").limit(1),
    ]);
    const burn = ((garmin.data ?? []) as { day: string; kcal_total: number }[]).map((d) => ({ day: d.day, kcal: Number(d.kcal_total) }));
    const synced = burn.filter((d) => d.day >= addDays(today, -14)).length >= 7;
    if (!synced) return { synced, check: null };
    return {
      synced,
      check: burnCheck({
        burn, today, eaten: dayTotals(food),
        scans: ((scans.data ?? []) as { scanned_on: string; weight_kg: number | string; fat_mass_kg: number | string }[])
          .map((s) => ({ scanned_on: s.scanned_on, weight_kg: Number(s.weight_kg), fat_mass_kg: Number(s.fat_mass_kg) })),
        creatineSince: (creatine.data?.[0] as { started_on: string } | undefined)?.started_on ?? null,
      }),
    };
  } catch {
    return { synced: false, check: null };
  }
}
