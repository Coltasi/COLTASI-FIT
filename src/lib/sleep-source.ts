import type { Supa } from "@/lib/data";

/**
 * Who owns a night's sleep hours. Saving the form with Garmin's own number untouched keeps it Garmin's;
 * changing the hours makes the night yours, and the hourly Garmin sync then leaves it alone.
 */
export async function sleepSource(supabase: Supa, night: string, hours: number): Promise<"garmin" | "manual"> {
  const { data } = await supabase.from("sleep_logs").select("hours, source").eq("night_of", night).maybeSingle();
  return data?.source === "garmin" && Math.abs(Number(data.hours) - hours) < 0.05 ? "garmin" : "manual";
}
