"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { currentUser } from "@/lib/supabase/user";
import { getContext } from "@/lib/data";
import { EVENING_COLS, EVENING_Q, SCALES, SIDE_EFFECTS, TIMINGS, eveningDone, eveningLabel, eveningNeedsSupport, needsSupport, type EveningKey, type EveningRow } from "@/lib/mind";
import { addDays } from "@/lib/dates";
import { SUPPORT_LINE, callClaude } from "@/lib/coach";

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

/** One tap on the evening check-in saves that one answer (1 to 4, or null to clear). */
export async function saveEvening(day: string, field: EveningKey, value: number | null) {
  const supabase = await createClient();
  const user = await currentUser(supabase);
  if (!user) redirect("/login");
  const { today } = await getContext();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day > today) return;
  if (!EVENING_Q.some((q) => q.k === field)) return;
  if (value !== null && !(Number.isInteger(value) && value >= 1 && value <= 4)) return;
  await supabase.from("mind_evenings").upsert({ day, [field]: value, updated_at: new Date().toISOString() }, { onConflict: "user_id,day" });
  revalidatePath("/mind");
  revalidatePath("/");
}

/** The note under one evening question. Empty clears it. */
export async function saveEveningNote(day: string, field: EveningKey, note: string) {
  const supabase = await createClient();
  const user = await currentUser(supabase);
  if (!user) redirect("/login");
  const { today } = await getContext();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day > today) return;
  if (!EVENING_Q.some((q) => q.k === field)) return;
  const v = note.trim().slice(0, 1000) || null;
  await supabase.from("mind_evenings").upsert({ day, [`${field}_note`]: v, updated_at: new Date().toISOString() }, { onConflict: "user_id,day" });
  revalidatePath("/mind");
  revalidatePath("/");
}

/**
 * The Coach reads tonight's answers and notes alongside the week (evenings, mood, sleep, training)
 * and writes a short reflection, saved on the evening row. A worrying note gets the support line, never the model.
 */
export async function reflectEvening(day: string): Promise<{ note: string | null; support?: boolean }> {
  const supabase = await createClient();
  const user = await currentUser(supabase);
  if (!user) redirect("/login");
  const { data: rows } = await supabase.from("mind_evenings").select(EVENING_COLS).gt("day", addDays(day, -7)).lte("day", day).order("day", { ascending: false });
  const eves = (rows ?? []) as EveningRow[];
  const tonight = eves.find((e) => e.day === day);
  if (!eveningDone(tonight)) return { note: null };
  const save = async (note: string) => {
    await supabase.from("mind_evenings").update({ coach_note: note, coach_at: new Date().toISOString() }).eq("day", day);
    revalidatePath("/mind");
    revalidatePath("/");
  };
  if (eveningNeedsSupport(tonight)) { await save(SUPPORT_LINE); return { note: SUPPORT_LINE, support: true }; }

  const since = addDays(day, -6);
  const [{ data: moods }, { data: sleeps }, { data: sessions }, { data: stoic }] = await Promise.all([
    supabase.from("mind_checkins").select("day, mood, energy, anxiety, sick, pain_areas").gte("day", since).lte("day", day),
    supabase.from("sleep_logs").select("night_of, hours, wake_feeling").gte("night_of", addDays(since, -1)).lte("night_of", day),
    supabase.from("sessions").select("session_date, title, status, feel").eq("status", "done").gte("session_date", since).lte("session_date", day),
    supabase.from("stoic_days").select("takeaway").eq("day", day).maybeSingle(),
  ]);
  const words = (e: EveningRow) => ({
    day: e.day,
    enjoyedSomething: eveningLabel("enjoyed", e.enjoyed), connection: eveningLabel("connected", e.connected),
    spokeUp: eveningLabel("spoke_up", e.spoke_up), handledStress: eveningLabel("stress", e.stress),
    notes: Object.fromEntries(EVENING_Q.map((q) => [q.k, e[`${q.k}_note` as const] ?? ""]).filter(([, n]) => n)),
  });
  const facts = {
    tonight: words(tonight!),
    earlierThisWeek: eves.filter((e) => e.day !== day).map(words),
    morningMood: moods ?? [], sleep: sleeps ?? [], workouts: sessions ?? [],
    stoicTakeawayToday: (stoic as { takeaway: string | null } | null)?.takeaway ?? null,
  };
  const text = await callClaude({
    max_tokens: 220,
    system:
      "You are the coach in a personal training app, reading tonight's evening check-in for the one person you train. " +
      "It asks whether they enjoyed something, had real connection with someone, spoke up for what they wanted, and how they handled stress, each on a four-step scale, with their own notes. " +
      "Write 2 or 3 short sentences, under 60 words, warm and direct, like a trainer who cares about the whole person. " +
      "Respond to what their notes actually say. If they wrote a Stoic takeaway this morning and it speaks to how the day went, connect the two in their words. Where you see a real link to their week (sleep, training, mood, a pattern across evenings), name it plainly. " +
      "If it was a hard day, acknowledge it without fixing it; if they held back, you may suggest one small, concrete thing for tomorrow. Credit wins specifically. " +
      "Never grade them, never call a low answer a failure, never diagnose, never mention medication. No emoji, no em dashes, no numbers they didn't give you.",
    messages: [{ role: "user", content: JSON.stringify(facts) }],
  }).catch(() => null);
  const note = text?.replace(/\u2014/g, ",").trim() || null;
  if (note) await save(note);
  return { note };
}
