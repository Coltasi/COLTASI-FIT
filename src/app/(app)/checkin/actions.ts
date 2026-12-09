"use server";

import { redirect } from "next/navigation";
import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { currentUser } from "@/lib/supabase/user";
import { sleepSource } from "@/lib/sleep-source";
import { getContext } from "@/lib/data";
import { writeCoachRead } from "@/lib/coach";
import { SCALES, needsSupport } from "@/lib/mind";
import { PAIN_AREAS, NOTE_MAX } from "@/lib/check-in";

const FEELINGS = ["energetic", "rested", "groggy", "tired", "exhausted"];
const FLAGS = ["interrupted", "woke_early", "restless", "nightmares", "good_dreams", "slept_through"];
const scale = (fd: FormData, k: string) => {
  const n = Math.round(Number(fd.get(k)));
  return n >= 1 && n <= 10 ? n : null;
};

/** Morning check-in: mood scales, body and habits saved in one go; sleep only if opened. Supplements tick live. */
export async function saveMorning(_prev: { error: string | null }, fd: FormData) {
  const supabase = await createClient();
  const user = await currentUser(supabase);
  if (!user) redirect("/login");
  const { today } = await getContext();

  // Sleep: optional. Only sent when the Sleep section was opened; otherwise Garmin's night is left alone.
  if (fd.has("hours")) {
    const hours = Number(fd.get("hours"));
    if (!(hours >= 0 && hours <= 24)) return { error: "Hours should be between 0 and 24." };
    const feeling = String(fd.get("wake_feeling") ?? "");
    const source = await sleepSource(supabase, String(fd.get("night_of")), hours);
    const { error: sErr } = await supabase.from("sleep_logs").upsert({
      night_of: String(fd.get("night_of")),
      hours,
      source,
      wake_feeling: FEELINGS.includes(feeling) ? feeling : null,
      flags: fd.getAll("flags").map(String).filter((f) => FLAGS.includes(f)),
    }, { onConflict: "user_id,night_of" });
    if (sErr) return { error: sErr.message };
  } else if (fd.has("wake_feeling")) {
    // Hours left to Garmin: only update how you woke up, on the night already logged.
    const feeling = String(fd.get("wake_feeling") ?? "");
    const { error: wErr } = await supabase.from("sleep_logs")
      .update({ wake_feeling: FEELINGS.includes(feeling) ? feeling : null })
      .eq("night_of", String(fd.get("night_of")));
    if (wErr) return { error: wErr.message };
  }

  // Mood scales and habits
  const vals: Record<string, number | null> = {};
  for (const s of SCALES) {
    vals[s.k] = scale(fd, s.k);
    if (vals[s.k] == null && s.k !== "sex_drive") return { error: `Set ${s.l.toLowerCase()} first.` };
  }
  const sick = fd.get("sick") === "on";
  const pains = [...new Set(fd.getAll("pain").map(String))].filter((p) => (PAIN_AREAS as string[]).includes(p));
  const { data: prev } = await supabase.from("mind_checkins").select("side_effects, notes").eq("day", today).maybeSingle();
  const row = {
    day: today,
    mood: vals.mood!, energy: vals.energy!, anxiety: vals.anxiety!, depression: vals.depression!, appetite: vals.appetite!, sex_drive: vals.sex_drive,
    breathwork: fd.get("breathwork") === "on",
    journaling: fd.get("journaling") === "on",
    side_effects: (prev?.side_effects as string[] | undefined) ?? [],
    notes: (prev?.notes as string | null | undefined) ?? null,
    sick,
    pain_areas: pains,
    body_note: sick || pains.length ? (String(fd.get("body_note") ?? "").trim().slice(0, NOTE_MAX) || null) : null,
    updated_at: new Date().toISOString(),
  };
  const { error: mErr } = await supabase.from("mind_checkins").upsert(row, { onConflict: "user_id,day" });
  if (mErr) return { error: mErr.message };

  // Sick or sore: refresh the Coach so it reacts today.
  if (sick || pains.length) {
    after(async () => {
      try { await writeCoachRead(supabase, { kind: "weigh_in" }); } catch (e) { console.error("Coach read failed", e); }
    });
  }

  revalidatePath("/", "layout");
  redirect(needsSupport(row) ? "/mind?support=1" : "/?checked=1");
}
