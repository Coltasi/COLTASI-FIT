"use server";

import { revalidatePath } from "next/cache";
import { getContext } from "@/lib/data";
import { addDays } from "@/lib/dates";
import { isUuid } from "@/lib/uuid";

export async function logHabit(habitId: string, day: string, done: boolean): Promise<{ error?: string }> {
  const { supabase, user, today } = await getContext();
  if (!isUuid(habitId) || (day !== today && day !== addDays(today, -1))) return { error: "Couldn't save that. Reload and try again." };
  const { error } = await supabase.from("habit_logs")
    .upsert({ habit_id: habitId, user_id: user.id, day, done: !!done }, { onConflict: "habit_id,day" });
  if (error) return { error: "Couldn't save. Check your signal and try again." };
  revalidatePath("/mind");
  revalidatePath("/");
  return {};
}
