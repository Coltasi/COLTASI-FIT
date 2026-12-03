"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { currentUser } from "@/lib/supabase/user";
import { getContext } from "@/lib/data";
import { SCALES, SIDE_EFFECTS, STRESS, TIMINGS, needsSupport } from "@/lib/mind";

const scale = (fd: FormData, k: string) => {
  const n = Math.round(Number(fd.get(k)));
  return n >= 1 && n <= 10 ? n : null;
};

export async function saveCheckIn(_prev: { error: string | null }, fd: FormData) {
  const supabase = await createClient();
  const user = await currentUser(supabase);
  if (!user) redirect("/login");
  const { today } = await getContext();
  const day = String(fd.get("day") ?? today);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day > today) return { error: "That day isn't valid." };
  const vals: Record<string, number | null> = {};
  for (const s of SCALES) {
    vals[s.k] = scale(fd, s.k);
    if (vals[s.k] == null && s.k !== "sex_drive") return { error: `Set ${s.l.toLowerCase()} first.` };
  }
  const notes = String(fd.get("notes") ?? "").trim().slice(0, 2000) || null;
  const extra = fd.getAll("side_effect_other").map(String).map((s) => s.trim()).filter(Boolean).slice(0, 3);
  const row = {
    day,
    mood: vals.mood!, energy: vals.energy!, anxiety: vals.anxiety!, depression: vals.depression!, appetite: vals.appetite!, sex_drive: vals.sex_drive,
    breathwork: fd.get("breathwork") === "on",
    journaling: fd.get("journaling") === "on",
    side_effects: [...new Set([...fd.getAll("side_effects").map(String).filter((s) => SIDE_EFFECTS.includes(s)), ...extra.map((s) => s.slice(0, 40))])],
    notes,
    updated_at: new Date().toISOString(),
  };
  const { error } = await supabase.from("mind_checkins").upsert(row, { onConflict: "user_id,day" });
  if (error) return { error: error.message };
  revalidatePath("/mind");
  redirect(needsSupport(row) ? "/mind?support=1" : "/mind?saved=1");
}

export async function toggleTick(itemId: string, day: string, on: boolean) {
  const supabase = await createClient();
  const user = await currentUser(supabase);
  if (!user) redirect("/login");
  if (on) await supabase.from("stack_ticks").upsert({ item_id: itemId, day }, { onConflict: "item_id,day" });
  else await supabase.from("stack_ticks").delete().eq("item_id", itemId).eq("day", day);
  revalidatePath("/mind");
}

export async function saveItem(_prev: { error: string | null }, fd: FormData) {
  const supabase = await createClient();
  const user = await currentUser(supabase);
  if (!user) redirect("/login");
  const { today } = await getContext();
  const id = String(fd.get("id") ?? "");
  const name = String(fd.get("name") ?? "").trim().slice(0, 60);
  if (!name) return { error: "Give it a name." };
  const kind = fd.get("kind") === "medication" ? "medication" : "supplement";
  const rawDose = String(fd.get("dose") ?? "").trim().replace(",", ".");
  const dose = rawDose ? Number(rawDose) : null;
  if (dose != null && !(dose > 0)) return { error: "Dose should be a number above 0." };
  const unit = String(fd.get("unit") ?? "").trim().slice(0, 20) || null;
  const t = String(fd.get("timing") ?? "");
  const timing = TIMINGS.some((x) => x.v === t) ? t : null;

  if (!id) {
    const { data, error } = await supabase.from("stack_items").insert({ name, kind, dose, unit, timing, started_on: today }).select("id").single();
    if (error) return { error: error.message };
    await supabase.from("stack_doses").insert({ item_id: data.id, dose, unit, from_date: today });
  } else {
    const { data: cur } = await supabase.from("stack_items").select("dose, unit").eq("id", id).single();
    const { error } = await supabase.from("stack_items").update({ name, kind, dose, unit, timing }).eq("id", id);
    if (error) return { error: error.message };
    const changed = (cur?.dose == null ? null : Number(cur.dose)) !== dose || (cur?.unit ?? null) !== unit;
    if (changed) {
      // Two changes on the same day: keep the last one only.
      await supabase.from("stack_doses").delete().eq("item_id", id).eq("from_date", today);
      await supabase.from("stack_doses").insert({ item_id: id, dose, unit, from_date: today });
    }
  }
  revalidatePath("/mind");
  redirect("/mind/stack");
}

export async function stopItem(fd: FormData) {
  const supabase = await createClient();
  const user = await currentUser(supabase);
  if (!user) redirect("/login");
  const { today } = await getContext();
  const id = String(fd.get("id") ?? "");
  const restart = fd.get("restart") === "1";
  await supabase.from("stack_items").update(restart ? { stopped_on: null } : { stopped_on: today }).eq("id", id);
  revalidatePath("/mind");
  redirect("/mind/stack");
}

/** One tap on the evening check-in saves that one answer. Tapping the chosen answer again clears it. */
export async function saveEvening(day: string, field: "enjoyed" | "connected" | "spoke_up" | "stress", value: boolean | string | null) {
  const supabase = await createClient();
  const user = await currentUser(supabase);
  if (!user) redirect("/login");
  const { today } = await getContext();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day > today) return;
  if (!["enjoyed", "connected", "spoke_up", "stress"].includes(field)) return;
  if (field === "stress") { if (value !== null && !STRESS.some((s) => s.v === value)) return; }
  else if (value !== null && typeof value !== "boolean") return;
  await supabase.from("mind_evenings").upsert({ day, [field]: value, updated_at: new Date().toISOString() }, { onConflict: "user_id,day" });
  revalidatePath("/mind");
  revalidatePath("/");
}
