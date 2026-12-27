import { isUuid } from "@/lib/uuid";
import { after } from "next/server";
import type { createClient } from "@/lib/supabase/server";
import { DEFAULT_WARMUP_MIN, WARMUP_MINS } from "@/lib/warmup";
import { AB_FINISHER_NAME, clampSets } from "@/lib/finisher";
import { addDays, todayIn } from "@/lib/dates";
import { writeCoachRead } from "@/lib/coach";
import { isSkipReason as isSkipDayReason } from "@/lib/skip-day";
import { FEELS, NOTE_MAX, PAIN_AREAS } from "@/lib/check-in";
import { isEffort } from "@/lib/effort";
import { findOrCreateExercise, savePlanOverride } from "@/lib/train-shared";
import type { SessionLiftRow } from "@/lib/rows";
import type { FoodOp, NewLift, Op } from "@/lib/offline/types";

/**
 * The server half of the offline outbox: applies one change the phone saved while logging a workout.
 * Every change carries the ids the phone made, so applying it twice does nothing the second time.
 * Throwing means "keep it on the phone and try again later". Returning means it's done.
 */
type Supa = Awaited<ReturnType<typeof createClient>>;
type Ctx = { supabase: Supa; userId: string; tz: string };

const WARMUPS = ["stairs", "elliptical", "treadmill", "rower", "stretch"];
const SET_EFFORTS = ["easy", "hard", "failed"];
const need = (...ids: unknown[]) => { for (const id of ids) if (!isUuid(id)) throw new BadOp("bad id"); };

/** A change that can never succeed (malformed). Reported back so it doesn't block the queue forever. */
export class BadOp extends Error {}

const fail = (e: { message: string } | null | undefined) => { if (e) throw new Error(e.message); };
const clampKg = (v: unknown) => (v == null || !Number.isFinite(Number(v)) ? null : Math.min(1000, Math.max(0, Math.round(Number(v) * 100) / 100)));
const clampReps = (v: unknown) => (v == null || !Number.isFinite(Number(v)) ? null : Math.min(200, Math.max(0, Math.round(Number(v)))));
const isoOr = (v: unknown) => (typeof v === "string" && !Number.isNaN(Date.parse(v)) && Date.parse(v) <= Date.now() + 5 * 60_000 ? new Date(v).toISOString() : new Date().toISOString());
const pickDate = (v: unknown, today: string) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && v <= today && v >= addDays(today, -366) ? v : today);

/** Inserts lifts and their sets with the phone's ids. Rows that already exist are left alone. */
async function insertLifts(c: Ctx, sessionId: string, lifts: NewLift[], fromPos: number) {
  if (!lifts.length) return;
  for (const l of lifts) need(l.seId, ...l.setIds);
  const rows = [];
  for (const [i, l] of lifts.entries()) {
    const exerciseId = isUuid(l.exerciseId) ? l.exerciseId : await findOrCreateExercise(c.supabase, c.userId, String(l.name ?? "").slice(0, 80));
    rows.push({
      id: l.seId, session_id: sessionId, exercise_id: exerciseId, position: fromPos + i,
      target_sets: Math.min(10, Math.max(1, Math.round(Number(l.targetSets) || l.setIds.length || 3))),
      rep_range: l.repRange ? String(l.repRange).slice(0, 20) : null,
      sub_for: isUuid(l.subFor) ? l.subFor : null, added: !!l.added, one_off: !!l.oneOff, skill: false,
    });
  }
  fail((await c.supabase.from("session_exercises").upsert(rows, { onConflict: "id", ignoreDuplicates: true })).error);
  const sets = lifts.flatMap((l) => l.setIds.map((id, k) => ({ id, session_exercise_id: l.seId, set_no: k + 1 })));
  if (sets.length) fail((await c.supabase.from("session_sets").upsert(sets, { onConflict: "id", ignoreDuplicates: true })).error);
}

/** Puts the session's lifts in the phone's order. Lifts the phone doesn't know about keep their place at the end. */
async function applyOrder(c: Ctx, sessionId: string, order: string[]) {
  const { data } = await c.supabase.from("session_exercises").select("id, position").eq("session_id", sessionId).order("position");
  const list = (data ?? []) as { id: string; position: number }[];
  const known = new Set(list.map((r) => r.id));
  const want = order.filter((id) => known.has(id));
  const rest = list.filter((r) => !want.includes(r.id)).map((r) => r.id);
  const final = [...want, ...rest];
  const pos = new Map(list.map((r) => [r.id, r.position]));
  const res = await Promise.all(final.map((id, k) => (pos.get(id) === k + 1 ? null : c.supabase.from("session_exercises").update({ position: k + 1 }).eq("id", id))));
  for (const r of res) if (r) fail(r.error);
}

export async function runOp(c: Ctx, op: Exclude<Op, FoodOp>): Promise<void> {
  const { supabase } = c;
  switch (op.a) {
    case "start": {
      need(op.sessionId);
      const { data: exists } = await supabase.from("sessions").select("id").eq("id", op.sessionId).maybeSingle();
      if (!exists) {
        const today = todayIn(c.tz);
        const row = {
          id: op.sessionId,
          kind: op.kind === "split" || op.kind === "kettlebell" ? op.kind : "custom",
          day_id: isUuid(op.dayId) ? op.dayId : null,
          title: String(op.title || "Workout").slice(0, 80),
          session_date: pickDate(op.date, today),
          warmup: op.warmup && WARMUPS.includes(op.warmup) ? op.warmup : null,
          warmup_min: WARMUP_MINS.includes(op.warmupMin) ? op.warmupMin : DEFAULT_WARMUP_MIN,
          finisher: op.finisher ? String(op.finisher).slice(0, 80) : null,
          finisher_moves: op.finisher && Array.isArray(op.finisherMoves)
            ? op.finisherMoves.map((m) => ({ name: String(m.name).slice(0, 80), dose: String(m.dose ?? "").slice(0, 40), sets: clampSets(m.sets), done: !!m.done }))
            : null,
          cooldown: !!op.cooldown,
        };
        let { error } = await supabase.from("sessions").insert(row);
        if (error?.code === "23505") {
          // Another workout is open (e.g. started on the laptop). If nothing was logged in it, it was a
          // false start: clear it so this one, which has your sets, can go in. Otherwise wait for you.
          const { data: open } = await supabase.from("sessions").select("id, session_exercises(session_sets(done))").eq("status", "in_progress").neq("id", op.sessionId);
          const empty = (open ?? []).filter((s) => !((s.session_exercises ?? []) as { session_sets: { done: boolean }[] | null }[]).some((x) => (x.session_sets ?? []).some((z) => z.done)));
          if (open?.length && empty.length === open.length) {
            fail((await supabase.from("sessions").delete().in("id", empty.map((s) => s.id)).eq("status", "in_progress")).error);
            ({ error } = await supabase.from("sessions").insert(row));
          } else throw new Error("Another workout is already open. Finish or discard it first.");
        }
        fail(error);
      }
      await insertLifts(c, op.sessionId, op.lifts ?? [], 1);
      return;
    }
    case "set": {
      need(op.setId);
      const done = !!op.done;
      fail((await supabase.from("session_sets")
        .update({ weight_kg: clampKg(op.kg), reps: clampReps(op.reps), done, done_at: done ? isoOr(op.at) : null, ...(done ? {} : { effort: null }) })
        .eq("id", op.setId)).error);
      return;
    }
    case "effort": {
      need(op.setId);
      const e = op.effort && SET_EFFORTS.includes(op.effort) ? op.effort : null;
      fail((await supabase.from("session_sets").update({ effort: e }).eq("id", op.setId)).error);
      return;
    }
    case "addSet": {
      need(op.seId, op.setId);
      const { data: have } = await supabase.from("session_sets").select("id").eq("id", op.setId).maybeSingle();
      if (have) return;
      const { data: last } = await supabase.from("session_sets").select("set_no").eq("session_exercise_id", op.seId).order("set_no", { ascending: false }).limit(1);
      const setNo = Math.max(Number(op.setNo) || 1, (last?.[0]?.set_no ?? 0) + 1);
      fail((await supabase.from("session_sets").insert({ id: op.setId, session_exercise_id: op.seId, set_no: setNo })).error);
      return;
    }
    case "delSet": {
      need(op.seId, op.setId);
      fail((await supabase.from("session_sets").delete().eq("id", op.setId).eq("session_exercise_id", op.seId)).error);
      return;
    }
    case "skip": {
      need(op.seId);
      const reason = op.reason && ["sore", "equipment", "time"].includes(op.reason) ? op.reason : null;
      if (reason) {
        const { data: done } = await supabase.from("session_sets").select("id").eq("session_exercise_id", op.seId).eq("done", true).limit(1);
        if (done?.length) return; // a lift with logged sets isn't skipped
      }
      fail((await supabase.from("session_exercises").update({ skipped_reason: reason, owed_cleared: false }).eq("id", op.seId)).error);
      return;
    }
    case "extra": {
      need(op.sessionId);
      if (!["warmup_done", "finisher_done", "cooldown_done"].includes(op.field)) throw new BadOp("bad field");
      fail((await supabase.from("sessions").update({ [op.field]: !!op.value }).eq("id", op.sessionId)).error);
      return;
    }
    case "warmup":
      need(op.sessionId);
      if (!WARMUPS.includes(op.warmup)) return;
      fail((await supabase.from("sessions").update({ warmup: op.warmup }).eq("id", op.sessionId).eq("status", "in_progress")).error);
      return;
    case "warmupMin":
      need(op.sessionId);
      if (!WARMUP_MINS.includes(op.min)) return;
      fail((await supabase.from("sessions").update({ warmup_min: op.min }).eq("id", op.sessionId).eq("status", "in_progress")).error);
      return;
    case "order":
      need(op.sessionId);
      await applyOrder(c, op.sessionId, (op.order ?? []).filter(isUuid));
      return;
    case "lifts": {
      need(op.sessionId);
      let lifts = op.lifts ?? [];
      if (op.replace) {
        need(op.replace);
        const { data: orig } = await supabase.from("session_exercises").select("id, exercise_id, sub_for, session_sets(done)").eq("id", op.replace).maybeSingle();
        const o = orig as unknown as (Pick<SessionLiftRow, "id" | "exercise_id" | "sub_for"> & { session_sets: { done: boolean }[] | null }) | null;
        if (o && (o.session_sets ?? []).some((z) => z.done)) lifts = []; // logged lifts are locked
        else {
          if (o) lifts = lifts.map((l) => ({ ...l, subFor: o.sub_for ?? o.exercise_id }));
          await insertLifts(c, op.sessionId, lifts, 1000);
          if (o) fail((await supabase.from("session_exercises").delete().eq("id", o.id)).error);
        }
      } else await insertLifts(c, op.sessionId, lifts, 1000);
      if (op.owedId && isUuid(op.owedId)) fail((await supabase.from("session_exercises").update({ owed_cleared: true }).eq("id", op.owedId)).error);
      await applyOrder(c, op.sessionId, (op.order ?? []).filter(isUuid));
      return;
    }
    case "finisher": {
      need(op.sessionId);
      const f = op.finisher;
      const moves = f?.moves?.map((m) => ({ name: String(m.name).slice(0, 80), dose: String(m.dose ?? "").slice(0, 40), sets: clampSets(m.sets), done: !!m.done })) ?? null;
      fail((await supabase.from("sessions").update({
        finisher: f ? String(f.name || AB_FINISHER_NAME).slice(0, 80) : null,
        finisher_moves: moves,
        finisher_done: !!moves?.some((m) => m.done),
      }).eq("id", op.sessionId)).error);
      return;
    }
    case "finisherMove": {
      const name = String(op.name ?? "").trim().replace(/\s+/g, " ").slice(0, 80);
      if (!name) return;
      const { data: lib } = await supabase.from("finishers").select("id, moves").eq("user_id", c.userId).eq("is_default", true).limit(1);
      const row = (lib ?? [])[0] as { id: string; moves: { name: string; dose: string; sets?: number }[] | null } | undefined;
      const moves = row?.moves ?? [];
      if (moves.some((m) => m.name.toLowerCase() === name.toLowerCase())) return;
      const next = [...moves, { name, dose: "", sets: 3 }].slice(-60);
      if (row) fail((await supabase.from("finishers").update({ moves: next }).eq("id", row.id)).error);
      else fail((await supabase.from("finishers").insert({ user_id: c.userId, name: AB_FINISHER_NAME, moves: next, is_default: true, position: 0 })).error);
      return;
    }
    case "dropOwed":
      need(op.owedId);
      fail((await supabase.from("session_exercises").update({ owed_cleared: true }).eq("id", op.owedId)).error);
      return;
    case "extraNote": {
      need(op.sessionId);
      const clean = String(op.note ?? "").trim().slice(0, 300);
      if (!clean) return;
      const { data } = await supabase.from("sessions").select("extra_note").eq("id", op.sessionId).maybeSingle();
      const merged = [data?.extra_note, clean].filter(Boolean).join(" ").slice(0, 300);
      fail((await supabase.from("sessions").update({ extra_note: merged }).eq("id", op.sessionId)).error);
      return;
    }
    case "focus": {
      const ok = op.group && ["shoulders", "back", "chest", "arms", "legs", "core"].includes(op.group);
      const until = ok ? addDays(todayIn(c.tz), 28) : null;
      fail((await supabase.from("profiles").update({ focus_group: ok ? op.group : null, focus_until: until }).eq("id", c.userId)).error);
      return;
    }
    case "finish":
      return finish(c, op);
    case "discard":
      need(op.sessionId);
      // Never deletes a finished workout, or one reopened for editing.
      fail((await supabase.from("sessions").delete().eq("id", op.sessionId).eq("status", "in_progress").is("edit_snapshot", null)).error);
      return;
    case "restart": {
      need(op.sessionId);
      const { data: s } = await supabase.from("sessions").select("id, finisher_moves").eq("id", op.sessionId).eq("status", "in_progress").is("edit_snapshot", null).maybeSingle();
      if (!s) return;
      const { data: exs } = await supabase.from("session_exercises").select("id").eq("session_id", op.sessionId);
      const ids = (exs ?? []).map((e: { id: string }) => e.id);
      if (ids.length) {
        fail((await supabase.from("session_sets").update({ weight_kg: null, reps: null, done: false, done_at: null, effort: null }).in("session_exercise_id", ids)).error);
        fail((await supabase.from("session_exercises").update({ skipped_reason: null }).in("id", ids)).error);
      }
      const moves = Array.isArray(s.finisher_moves) ? (s.finisher_moves as { name: string; dose: string }[]).map((m) => ({ ...m, done: false })) : s.finisher_moves;
      fail((await supabase.from("sessions").update({ warmup_done: false, finisher_done: false, cooldown_done: false, finisher_moves: moves }).eq("id", op.sessionId)).error);
      return;
    }
    case "skipDay": {
      if (!isSkipDayReason(op.reason)) throw new BadOp("bad reason");
      const day = pickDate(op.date, todayIn(c.tz));
      fail((await supabase.from("skipped_days").upsert(
        { day, day_id: isUuid(op.dayId) ? op.dayId : null, day_name: op.dayName ? String(op.dayName).slice(0, 80) : null, reason: op.reason, note: String(op.note ?? "").trim().slice(0, 500) || null },
        { onConflict: "user_id,day" },
      )).error);
      return;
    }
    case "undoSkipDay":
      fail((await supabase.from("skipped_days").delete().eq("day", pickDate(op.date, todayIn(c.tz)))).error);
      return;
    default:
      throw new BadOp("unknown change");
  }
}

/** Finish, as the Finish button does it, minus the page change. Only an open workout can be finished. */
async function finish(c: Ctx, op: Extract<Op, { a: "finish" }>) {
  const { supabase } = c;
  need(op.sessionId);
  const feel = op.feel && (FEELS as string[]).includes(op.feel) ? op.feel : null;
  const pain_areas = [...new Set((op.pains ?? []).map(String))].filter((p) => (PAIN_AREAS as string[]).includes(p));
  const notes = String(op.notes ?? "").trim().slice(0, NOTE_MAX) || null;
  const effort = op.effort && isEffort(op.effort) ? op.effort : null;
  const finishedAt = isoOr(op.at);
  const { data: cur } = await supabase.from("sessions").select("status, edit_snapshot, session_date, started_at").eq("id", op.sessionId).maybeSingle();
  if (!cur || cur.status !== "in_progress" || cur.edit_snapshot) return; // already finished (or gone): nothing to do
  // The workout counts on the day you finished it (in your time zone), unless it was logged for a past day.
  const backdated = !!cur.started_at && !!cur.session_date && cur.session_date !== todayIn(c.tz, new Date(cur.started_at));
  const { data: s, error } = await supabase
    .from("sessions")
    .update({ status: "done", finished_at: finishedAt, session_date: backdated ? cur.session_date : todayIn(c.tz, new Date(finishedAt)), feel, pain_areas, notes, effort })
    .eq("id", op.sessionId)
    .eq("status", "in_progress")
    .select("kind, day_id, session_exercises(exercise_id, position, target_sets, rep_range, sub_for, added, one_off, session_sets(id))")
    .maybeSingle();
  fail(error);
  if (!s) return;
  // Carry-over: a Split day's final lift list becomes that day's plan for next time.
  if (s.kind === "split" && s.day_id) {
    try {
      await savePlanOverride(supabase, c.userId, s.day_id, ((s.session_exercises ?? []) as unknown as (Pick<SessionLiftRow, "exercise_id" | "position" | "target_sets" | "rep_range" | "sub_for" | "added" | "one_off"> & { session_sets: { id: string }[] | null })[])
        .filter((x) => !x.one_off)
        .sort((a, b) => a.position - b.position)
        .map((x) => ({ exercise_id: x.exercise_id, target_sets: Math.min(10, Math.max(1, (x.session_sets ?? []).length || x.target_sets)), rep_range: x.rep_range, sub_for: x.sub_for, added: x.added })));
    } catch (e) {
      console.error("Saving plan override failed", e);
    }
  }
  // The Coach reads the workout once it's synced.
  after(async () => {
    try {
      await writeCoachRead(supabase, { kind: "session", sourceId: op.sessionId });
    } catch (e) {
      console.error("Coach read failed", e);
    }
  });
}
