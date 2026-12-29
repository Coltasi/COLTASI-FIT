import type { Supa } from "@/lib/data";
import { addDays } from "@/lib/dates";

/** Garmin's sleep in hours, kept to the minute. The garmin-sync function rounds the same way. */
export const garminHours = (seconds: number) => Math.round((seconds / 3600) * 1000) / 1000;

/**
 * The hours to store for a night. The watch wins: typed hours only count when Garmin has nothing for that night.
 * Garmin files sleep under the morning you woke; the app files it under the night before.
 */
export async function sleepHours(supabase: Supa, night: string, typed: number): Promise<{ hours: number; source: "garmin" | "manual" }> {
  const { data, error } = await supabase.from("garmin_days").select("sleep_seconds").eq("day", addDays(night, 1)).maybeSingle();
  if (error) throw new Error(error.message);
  return data?.sleep_seconds ? { hours: garminHours(data.sleep_seconds), source: "garmin" } : { hours: typed, source: "manual" };
}
