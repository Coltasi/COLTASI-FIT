"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { currentUser } from "@/lib/supabase/user";
import { getContext } from "@/lib/data";

const okDay = (day: string, today: string) => /^\d{4}-\d{2}-\d{2}$/.test(day) && day <= today;

/** Marks today's Daily Stoic entry read (or not). */
export async function setStoicRead(day: string, read: boolean) {
  const supabase = await createClient();
  if (!(await currentUser(supabase))) redirect("/login");
  const { today } = await getContext();
  if (!okDay(day, today)) return;
  await supabase.from("stoic_days").upsert({ day, read, updated_at: new Date().toISOString() }, { onConflict: "user_id,day" });
  revalidatePath("/");
}

/** Your one-line takeaway from today's entry. Saving one also marks it read. */
export async function saveStoicTakeaway(day: string, text: string) {
  const supabase = await createClient();
  if (!(await currentUser(supabase))) redirect("/login");
  const { today } = await getContext();
  if (!okDay(day, today)) return;
  const takeaway = text.trim().slice(0, 300) || null;
  await supabase.from("stoic_days").upsert({ day, takeaway, ...(takeaway ? { read: true } : {}), updated_at: new Date().toISOString() }, { onConflict: "user_id,day" });
  revalidatePath("/");
}
