"use server";

import { DEFAULT_WARMUP_MIN, WARMUP_MINS } from "@/lib/warmup";
import { clampSets } from "@/lib/finisher";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { addDays, todayIn } from "@/lib/dates";
import { getTz } from "@/lib/tz";
import { writeCoachRead } from "@/lib/coach";
import { parseCheckIn } from "@/lib/check-in";
import { currentUser } from "@/lib/supabase/user";
import { AB_FINISHER_NAME } from "@/lib/finisher";
import { isAbMove, isLift } from "@/lib/library";
import { findOrCreateExercise } from "@/lib/train-shared";

async function ctx() {
  const supabase = await createClient();
  const user = await currentUser(supabase);
  if (!user) redirect("/login");
  return { supabase, user };
}

const isWarmupMin = (m: number) => WARMUP_MINS.includes(m);
const WARMUPS = ["stairs", "elliptical", "treadmill", "rower", "stretch"];
type Supa = Awaited<ReturnType<typeof createClient>>;
type NewLift = { exercise_id: string; target_sets: number; rep_range: string | null; sub_for?: string | null; added?: boolean; one_off?: boolean; skill?: boolean };

/** Inserts lifts (and their empty sets) into a session, numbered from `fromPos`. Returns the new session_exercise ids. */
async function insertLifts(supabase: Supa, sessionId: string, lifts: NewLift[], fromPos: number): Promise<string[]> {
  if (!lifts.length) return [];
  const { data: ses, error } = await supabase
    .from("session_exercises")
    .insert(lifts.map((l, i) => ({
      session_id: sessionId, exercise_id: l.exercise_id, position: fromPos + i, target_sets: l.target_sets,
      rep_range: l.rep_range, sub_for: l.sub_for ?? null, added: !!l.added, one_off: !!l.one_off, skill: !!l.skill,
    })))
    .select("id, target_sets, position");
  if (error) throw new Error(error.message);
  const rows = ((ses ?? []) as { id: string; target_sets: number; position: number }[]).sort((a, b) => a.position - b.position);
  const sets = rows.flatMap((se) => Array.from({ length: se.target_sets }, (_, k) => ({ session_exercise_id: se.id, set_no: k + 1 })));
  if (sets.length) {
    const { error: e2 } = await supabase.from("session_sets").insert(sets);
    if (e2) throw new Error(e2.message);
  }
  return rows.map((r) => r.id);
}

/** Sends you to the workout that's already in progress, if there is one. */
async function goToOpenSession(supabase: Supa) {
  const { data: open } = await supabase.from("sessions").select("id").eq("status", "in_progress").order("started_at", { ascending: false }).limit(1);
  if (open?.length) redirect(`/train/session/${open[0].id}`);
}

function parseMoves(raw: FormDataEntryValue | null): { name: string; dose: string; sets: number; done: boolean }[] | null {
  try {
    const j = JSON.parse(String(raw ?? ""));
    if (!Array.isArray(j)) return null;
    return j
      .map((m: { name?: unknown; dose?: unknown; sets?: unknown } | null) => ({ name: String(m?.name ?? "").trim().slice(0, 80), dose: String(m?.dose ?? "").trim().slice(0, 40), sets: clampSets(m?.sets), done: false }))
      .filter((m) => m.name);
  } catch {
    return null;
  }
}

/** A day picked on the history calendar: today or up to a year back. Anything else means today. */
function pickDate(v: FormDataEntryValue | string | null | undefined, today: string): string {
  const d = typeof v === "string" ? v : "";
  return /^\d{4}-\d{2}-\d{2}$/.test(d) && d <= today && d >= addDays(today, -366) ? d : today;
}

/**
 * Starts a program day. Builds from the user's plan override for that day when there is one.
 * With quick=1 (the Start button on Overview) it uses the defaults: 10 min Treadmill warm-up, the default
 * finisher and a cool-down.
 */
export async function startSession(formData: FormData) {
  const { supabase } = await ctx();
  const today = todayIn(await getTz());
  const dayId = String(formData.get("day_id") ?? "");
  const quick = formData.get("quick") === "1";
  // Logging a past day from the history calendar files the workout under that day.
  const date = pickDate(formData.get("date"), today);

  await goToOpenSession(supabase);

  const [{ data: day }, { data: over }, { data: fins }] = await Promise.all([
    supabase.from("program_days").select("id, program, name, program_exercises(exercise_id, position, target_sets, rep_range, exercises(name))").eq("id", dayId).single(),
    supabase.from("plan_overrides").select("exercise_id, position, target_sets, rep_range, sub_for, added, exercises!plan_overrides_exercise_id_fkey(name)").eq("day_id", dayId).order("position"),
    supabase.from("finishers").select("id, name, moves, is_default").order("position"),
  ]);
  if (!day) throw new Error("That workout day no longer exists.");

  let warmup = String(formData.get("warmup") ?? "");
  const warmupMin = Number(formData.get("warmup_min"));
  let cooldown = formData.get("cooldown") === "on";
  let finisher: string | null = null;
  let moves: { name: string; dose: string; done: boolean }[] | null = null;
  if (quick && day.program === "holiday") {
    // Away from the gym: no machine warm-up, no cool-down. The holiday workouts carry their own finisher.
    warmup = "";
    cooldown = false;
  } else if (quick) {
    warmup = "treadmill";
    cooldown = true;
    const list = (fins ?? []) as { name: string; moves: { name: string; dose: string }[] | null; is_default: boolean }[];
    const f = list.find((x) => x.is_default) ?? list[0];
    if (f) { finisher = f.name; moves = (f.moves ?? []).map((m) => ({ name: m.name, dose: m.dose, done: false })); }
  } else {
    finisher = String(formData.get("finisher") ?? "").trim() || null;
    moves = finisher ? parseMoves(formData.get("finisher_moves")) : null;
  }

  const { data: session, error } = await supabase
    .from("sessions")
    .insert({
      kind: day.program === "split" ? "split" : "kettlebell",
      day_id: day.id,
      title: day.name,
      session_date: date,
      warmup: WARMUPS.includes(warmup) ? warmup : null,
      warmup_min: isWarmupMin(warmupMin) ? warmupMin : DEFAULT_WARMUP_MIN,
      finisher,
      finisher_moves: moves,
      cooldown,
    })
    .select("id")
    .single();
  if (error?.code === "23505") await goToOpenSession(supabase);
  if (error || !session) throw new Error(error?.message ?? "Could not start the session.");

  // Ab moves and retired exercises never make it into the lift list, whatever a saved day says.
  type Planned = { exercise_id: string; position: number; target_sets: number; rep_range: string | null; sub_for?: string | null; added?: boolean; exercises: { name: string } | null };
  const lifts = (rows: unknown) => ((rows ?? []) as Planned[]).filter((r) => isLift(r.exercises?.name ?? "")).sort((a, b) => a.position - b.position);
  const saved = lifts(over);
  const plan: NewLift[] = (saved.length ? saved : lifts(day.program_exercises))
    .map((r) => ({ exercise_id: r.exercise_id, target_sets: r.target_sets, rep_range: r.rep_range, sub_for: r.sub_for, added: r.added }));
  await insertLifts(supabase, session.id, plan, 1);
  revalidatePath("/", "layout");
  redirect(`/train/session/${session.id}`);
}

export async function startCustom(fd?: FormData) {
  const { supabase } = await ctx();
  const today = todayIn(await getTz());
  const date = pickDate(fd instanceof FormData ? fd.get("date") : null, today);
  // Only one workout can be open at a time (also enforced by the database), so a double tap
  // or a second device lands on the session that's already running instead of making a twin.
  await goToOpenSession(supabase);
  const { data: session, error } = await supabase
    .from("sessions")
    .insert({ kind: "custom", title: "Custom workout", session_date: date })
    .select("id")
    .single();
  if (error?.code === "23505") await goToOpenSession(supabase);
  if (error || !session) throw new Error(error?.message ?? "Could not start the session.");
  redirect(`/train/session/${session.id}`);
}


export async function addExercise(sessionId: string, formData: FormData) {
  const { supabase, user } = await ctx();
  const name = String(formData.get("name") ?? "").trim();
  if (!name) return;
  const sets = Math.min(10, Math.max(1, Number(formData.get("sets")) || 3));
  const reps = String(formData.get("reps") ?? "").trim();
  const weightKg = Number(formData.get("weight_kg")) || null;
  if (isAbMove(name)) {
    // An ab move goes to today's finisher, not the lift list.
    await supabase.from("sessions").update({ finisher: AB_FINISHER_NAME, finisher_moves: [{ name, dose: reps, sets, done: false }], finisher_done: false }).eq("id", sessionId);
    revalidatePath(`/train/session/${sessionId}`);
    revalidatePath(`/train/session/${sessionId}/edit`);
    return;
  }
  const exerciseId = await findOrCreateExercise(supabase, user.id, name);
  const [{ data: last }, { data: sess }] = await Promise.all([
    supabase.from("session_exercises").select("position").eq("session_id", sessionId).order("position", { ascending: false }).limit(1),
    supabase.from("sessions").select("kind").eq("id", sessionId).single(),
  ]);
  const { data: se, error } = await supabase
    .from("session_exercises")
    .insert({ session_id: sessionId, exercise_id: exerciseId, position: (last?.[0]?.position ?? 0) + 1, target_sets: sets, rep_range: reps || null, added: sess?.kind === "split" })
    .select("id")
    .single();
  if (error || !se) throw new Error(error?.message ?? "Could not add that exercise.");
  await supabase.from("session_sets").insert(
    Array.from({ length: sets }, (_, k) => ({ session_exercise_id: se.id, set_no: k + 1, weight_kg: weightKg, reps: reps && /^\d+$/.test(reps) ? Number(reps) : null })),
  );
  revalidatePath(`/train/session/${sessionId}`);
  revalidatePath(`/train/session/${sessionId}/edit`);
}

export async function removeExercise(sessionId: string, sessionExerciseId: string) {
  const { supabase } = await ctx();
  const { data: done } = await supabase.from("session_sets").select("id").eq("session_exercise_id", sessionExerciseId).eq("done", true).limit(1);
  if (done?.length) return; // logged lifts are locked
  await supabase.from("session_exercises").delete().eq("id", sessionExerciseId);
  revalidatePath(`/train/session/${sessionId}/edit`);
  revalidatePath(`/train/session/${sessionId}`);
}

export async function moveExercise(sessionId: string, sessionExerciseId: string, dir: -1 | 1) {
  const { supabase } = await ctx();
  const { data } = await supabase.from("session_exercises").select("id, position").eq("session_id", sessionId).order("position");
  const list = (data ?? []) as { id: string; position: number }[];
  const i = list.findIndex((r) => r.id === sessionExerciseId);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j], list[i]];
  await Promise.all(list.map((r, k) => supabase.from("session_exercises").update({ position: k + 1 }).eq("id", r.id)));
  revalidatePath(`/train/session/${sessionId}/edit`);
  revalidatePath(`/train/session/${sessionId}`);
}

export async function saveEditedSession(sessionId: string, fd: FormData) {
  const { supabase } = await ctx();
  // The workout keeps its original finish time, and next time's plan isn't touched.
  const { data: cur } = await supabase.from("sessions").select("edit_snapshot").eq("id", sessionId).maybeSingle();
  const snap = (cur?.edit_snapshot ?? null) as { finished_at?: string | null } | null;
  if (!snap) redirect("/train"); // already saved or cancelled elsewhere
  const { data: saved } = await supabase
    .from("sessions")
    .update({ status: "done", finished_at: snap.finished_at ?? new Date().toISOString(), edit_snapshot: null, ...parseCheckIn(fd) })
    .eq("id", sessionId)
    .eq("status", "in_progress")
    .select("id")
    .maybeSingle();
  if (saved) {
    // Coach re-reads the corrected workout, replacing its earlier read of it.
    after(async () => {
      try {
        await supabase.from("coach_reads").delete().eq("kind", "session").eq("source_id", sessionId);
        await writeCoachRead(supabase, { kind: "session", sourceId: sessionId });
      } catch (e) {
        console.error("Coach re-read failed", e);
      }
    });
  }
  revalidatePath("/", "layout");
  redirect(`/train/session/${sessionId}?saved=1`);
}

export async function discardSession(sessionId: string) {
  const { supabase } = await ctx();
  // Never deletes a finished workout that's open for editing (that's Cancel's job).
  await supabase.from("sessions").delete().eq("id", sessionId).eq("status", "in_progress").is("edit_snapshot", null);
  revalidatePath("/", "layout");
  redirect("/train");
}

/** Throws away an in-progress workout and goes to the workout picker to start a different one. */
/** A finished workout reopened for editing: delete it outright (asked for from Options, confirmed once). */
export async function deleteEditedSession(sessionId: string) {
  const { supabase } = await ctx();
  await supabase.from("sessions").delete().eq("id", sessionId).not("edit_snapshot", "is", null);
  revalidatePath("/", "layout");
  redirect("/train");
}

/** Reopens a finished workout so you can fix it. Cancel puts it back exactly as it was. */
export async function reopenSession(sessionId: string) {
  const { supabase } = await ctx();
  await goToOpenSession(supabase); // only one workout can be open at a time
  const { error } = await supabase.rpc("reopen_session", { p_session: sessionId });
  if (error) throw new Error(error.message);
  revalidatePath("/", "layout");
  redirect(`/train/session/${sessionId}`);
}

/** Throws away edits to a finished workout. */
export async function cancelEdit(sessionId: string) {
  const { supabase } = await ctx();
  const { error } = await supabase.rpc("cancel_session_edit", { p_session: sessionId });
  if (error) throw new Error(error.message);
  revalidatePath("/", "layout");
  redirect(`/train/session/${sessionId}`);
}
