"use server";

import { getContext } from "@/lib/data";
import { addDays } from "@/lib/dates";
import { isWeighDay } from "@/lib/weigh";

export type LogDue = { morning: boolean; weigh: boolean; evening: boolean };

/** What the Log sheet should show under "Due today". Anything already logged drops back to "Anytime". */
export async function getLogDue(): Promise<LogDue> {
  const { supabase, today, tz } = await getContext();
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", hourCycle: "h23" }).format(new Date()));
  const weighDay = isWeighDay(today);
  const [{ data: sleep }, { data: mind }, { data: eve }, { data: wi }, { data: scan }] = await Promise.all([
    supabase.from("sleep_logs").select("night_of").eq("night_of", addDays(today, -1)).maybeSingle(),
    supabase.from("mind_checkins").select("day").eq("day", today).maybeSingle(),
    hour >= 17 ? supabase.from("mind_evenings").select("day").eq("day", today).maybeSingle() : Promise.resolve({ data: null }),
    weighDay ? supabase.from("weigh_ins").select("id").eq("measured_on", today).limit(1) : Promise.resolve({ data: [] }),
    weighDay ? supabase.from("scans").select("id").eq("scanned_on", today).not("weight_kg", "is", null).limit(1) : Promise.resolve({ data: [] }),
  ]);
  return {
    morning: !sleep || !mind,
    weigh: weighDay && !(wi?.length) && !(scan?.length),
    evening: hour >= 17 && !eve,
  };
}
