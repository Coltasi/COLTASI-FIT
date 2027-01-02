"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { currentUser } from "@/lib/supabase/user";
import { EVENING_COLS, EVENING_Q, eveningDone, eveningLabel, eveningNeedsSupport, type EveningRow, toFive } from "@/lib/mind";
import { addDays } from "@/lib/dates";
import { SUPPORT_LINE, callClaude } from "@/lib/coach";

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
  const [{ data: moods }, { data: sleeps }, { data: sessions }] = await Promise.all([
    supabase.from("mind_checkins").select("day, mood, energy, anxiety, sick, pain_areas").gte("day", since).lte("day", day),
    supabase.from("sleep_logs").select("night_of, hours, wake_feeling").gte("night_of", addDays(since, -1)).lte("night_of", day),
    supabase.from("sessions").select("session_date, title, status, feel").eq("status", "done").gte("session_date", since).lte("session_date", day),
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
    morningMood: (moods ?? []).map((m) => ({ ...m, mood: toFive(m.mood), energy: toFive(m.energy), anxiety: toFive(m.anxiety) })), sleep: sleeps ?? [], workouts: sessions ?? [],
  };
  const text = await callClaude({
    max_tokens: 120,
    system:
      "You are the coach in a personal training app, reading tonight's evening check-in for the one person you train. " +
      "It asks whether they enjoyed something, had real connection with someone, spoke up for what they wanted, and how they handled stress, each on a four-step scale, with their own notes. " +
      "Write at most 2 short sentences, under 28 words in total, warm and direct, like a trainer who cares about the whole person. It is shown large, under a headline. " +
      "Respond to what their notes actually say. Where you see a real link to their week (sleep, training, mood, a pattern across evenings), name it plainly. " +
      "If it was a hard day, acknowledge it without fixing it; if they held back, you may suggest one small, concrete thing for tomorrow. Credit wins specifically. " +
      "Never grade them, never call a low answer a failure, never diagnose, never mention medication. No emoji, no em dashes, no numbers they didn't give you.",
    messages: [{ role: "user", content: JSON.stringify(facts) }],
  }).catch(() => null);
  const note = text?.replace(/\u2014/g, ",").trim() || null;
  if (note) await save(note);
  return { note };
}
