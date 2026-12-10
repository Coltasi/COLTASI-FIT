import { after } from "next/server";
import type { createClient } from "@/lib/supabase/server";
import { addDays, todayIn } from "@/lib/dates";
import { BadOp } from "@/lib/train-ops";
import { sleepSource } from "@/lib/sleep-source";
import { writeCoachRead } from "@/lib/coach";
import { EVENING_Q, SCALES, SIDE_EFFECTS, TIMINGS } from "@/lib/mind";
import { NOTE_MAX, PAIN_AREAS } from "@/lib/check-in";
import type { MeOp, MindValues, SleepValues } from "@/lib/offline/types";

/** The server half of check-ins, Mind, sleep, weigh-ins and steps saved on the phone. Throwing keeps the change on the phone to retry. */
type Supa = Awaited<ReturnType<typeof createClient>>;
type Ctx = { supabase: Supa; userId: string; tz: string };

const FEELINGS = ["energetic", "rested", "groggy", "tired", "exhausted"];
const FLAGS = ["interrupted", "woke_early", "restless", "nightmares", "good_dreams", "slept_through"];
const isUuid = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

/** A value the database will never accept must not block the queue for good; anything else is retried. */
const fail = (e: { message: string; code?: string } | null | undefined) => {
  if (!e) return;
  if (/^2[23]/.test(e.code ?? "") && e.code !== "23505") throw new BadOp(e.message);
  throw new Error(e.message);
};

/** The day the phone said. A change that waited weeks to sync still lands on its own day. */
function okDay(v: unknown, tz: string) {
  const today = todayIn(tz);
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v) || v > addDays(today, 1) || v < addDays(today, -366)) throw new BadOp("bad day");
  return v;
}

const scale = (v: unknown) => (Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 10 ? (v as number) : null);
function mindRow(m: MindValues) {
  const vals: Record<string, number | null> = {};
  for (const s of SCALES) {
    vals[s.k] = scale(m?.[s.k]);
    if (vals[s.k] == null && s.k !== "sex_drive") throw new BadOp(`no ${s.k}`);
  }
  return {
    mood: vals.mood!, energy: vals.energy!, anxiety: vals.anxiety!, depression: vals.depression!, appetite: vals.appetite!, sex_drive: vals.sex_drive,
    breathwork: !!m.breathwork, journaling: !!m.journaling, updated_at: new Date().toISOString(),
  };
}

async function saveSleepRow(c: Ctx, s: SleepValues, note?: string | null) {
  const night = okDay(s.night, c.tz);
  const hours = Number(s.hours);
  if (!(hours >= 0 && hours <= 24)) throw new BadOp("bad hours");
  fail((await c.supabase.from("sleep_logs").upsert({
    night_of: night, hours, source: await sleepSource(c.supabase, night, hours),
    wake_feeling: s.wake_feeling && FEELINGS.includes(s.wake_feeling) ? s.wake_feeling : null,
    flags: (s.flags ?? []).filter((f) => FLAGS.includes(f)),
    ...(note !== undefined ? { note: String(note ?? "").trim().slice(0, 1000) || null } : {}),
  }, { onConflict: "user_id,night_of" })).error);
}

const coachLater = (c: Ctx, sourceId?: string) =>
  after(async () => {
    try { await writeCoachRead(c.supabase, { kind: "weigh_in", sourceId }); } catch (e) { console.error("Coach read failed", e); }
  });

export async function runMeOp(c: Ctx, op: MeOp): Promise<void> {
  const { supabase } = c;
  switch (op.a) {
    case "morning": {
      const day = okDay(op.day, c.tz);
      const row = mindRow(op.mind);
      if (op.sleep) await saveSleepRow(c, op.sleep);
      else if (op.wake) {
        // Hours left to Garmin: only how you woke up. If Garmin hasn't delivered the night yet, the phone holds it and sends "wake" later.
        const wake = op.wake.wake_feeling && FEELINGS.includes(op.wake.wake_feeling) ? op.wake.wake_feeling : null;
        fail((await supabase.from("sleep_logs").update({ wake_feeling: wake }).eq("night_of", okDay(op.wake.night, c.tz))).error);
      }
      const sick = !!op.mind.sick;
      const pains = [...new Set((op.mind.pain_areas ?? []).map(String))].filter((p) => (PAIN_AREAS as string[]).includes(p));
      // Side effects and notes belong to the Mind check-in: left as they are.
      fail((await supabase.from("mind_checkins").upsert({
        day, ...row, sick, pain_areas: pains,
        body_note: sick || pains.length ? (String(op.mind.body_note ?? "").trim().slice(0, NOTE_MAX) || null) : null,
      }, { onConflict: "user_id,day" })).error);
      // Sick or sore: refresh the Coach so it reacts.
      if (sick || pains.length) coachLater(c);
      return;
    }
    case "wake": {
      if (!FEELINGS.includes(op.wake_feeling)) throw new BadOp("bad feeling");
      // Never replaces an answer the night already has.
      fail((await supabase.from("sleep_logs").update({ wake_feeling: op.wake_feeling }).eq("night_of", okDay(op.night, c.tz)).is("wake_feeling", null)).error);
      return;
    }
    case "mindCheckin": {
      const effects = (op.mind.side_effects ?? []).map((s) => String(s).trim()).filter(Boolean);
      fail((await supabase.from("mind_checkins").upsert({
        day: okDay(op.day, c.tz), ...mindRow(op.mind),
        side_effects: [...new Set([...effects.filter((s) => SIDE_EFFECTS.includes(s)), ...effects.filter((s) => !SIDE_EFFECTS.includes(s)).slice(0, 3).map((s) => s.slice(0, 40))])],
        notes: String(op.mind.notes ?? "").trim().slice(0, 2000) || null,
      }, { onConflict: "user_id,day" })).error);
      return;
    }
    case "tick": {
      if (!isUuid(op.itemId)) throw new BadOp("bad id");
      const day = okDay(op.day, c.tz);
      if (op.on) fail((await supabase.from("stack_ticks").upsert({ item_id: op.itemId, day }, { onConflict: "item_id,day" })).error);
      else fail((await supabase.from("stack_ticks").delete().eq("item_id", op.itemId).eq("day", day)).error);
      return;
    }
    case "stackItem": {
      const i = op.item;
      if (!isUuid(i?.id)) throw new BadOp("bad id");
      const day = okDay(op.day, c.tz);
      const name = String(i.name ?? "").trim().slice(0, 60);
      if (!name) throw new BadOp("no name");
      const dose = i.dose != null && Number(i.dose) > 0 ? Number(i.dose) : null;
      const unit = String(i.unit ?? "").trim().slice(0, 20) || null;
      const fields = { name, kind: i.kind === "medication" ? "medication" : "supplement", dose, unit, timing: TIMINGS.some((x) => x.v === i.timing) ? i.timing : null };
      const { data: cur, error } = await supabase.from("stack_items").select("dose, unit").eq("id", i.id).maybeSingle();
      fail(error);
      if (!cur) {
        if (!op.isNew) return; // removed elsewhere
        fail((await supabase.from("stack_items").insert({ id: i.id, ...fields, started_on: day })).error);
      } else {
        fail((await supabase.from("stack_items").update(fields).eq("id", i.id)).error);
        const same = (cur.dose == null ? null : Number(cur.dose)) === dose && (cur.unit ?? null) === unit;
        if (same && !op.isNew) return;
      }
      // Two changes on the same day: keep the last one only.
      fail((await supabase.from("stack_doses").delete().eq("item_id", i.id).eq("from_date", day)).error);
      fail((await supabase.from("stack_doses").insert({ item_id: i.id, dose, unit, from_date: day })).error);
      return;
    }
    case "stackStop": {
      if (!isUuid(op.itemId)) throw new BadOp("bad id");
      fail((await supabase.from("stack_items").update({ stopped_on: op.restart ? null : okDay(op.day, c.tz) }).eq("id", op.itemId)).error);
      return;
    }
    case "evening":
    case "eveningNote": {
      if (!EVENING_Q.some((q) => q.k === op.field)) throw new BadOp("bad question");
      let patch: Record<string, unknown>;
      if (op.a === "evening") {
        if (op.value !== null && !(Number.isInteger(op.value) && op.value >= 1 && op.value <= 4)) throw new BadOp("bad answer");
        patch = { [op.field]: op.value };
      } else patch = { [`${op.field}_note`]: String(op.note ?? "").trim().slice(0, 1000) || null };
      fail((await supabase.from("mind_evenings").upsert({ day: okDay(op.day, c.tz), ...patch, updated_at: new Date().toISOString() }, { onConflict: "user_id,day" })).error);
      return;
    }
    case "sleep":
      return saveSleepRow(c, op.sleep, op.sleep.note);
    case "weigh": {
      const kg = Number(op.kg);
      if (!kg || kg < 20 || kg > 400) throw new BadOp("bad weight");
      const { data, error } = await supabase.from("weigh_ins")
        .upsert({ measured_on: okDay(op.day, c.tz), weight_kg: Math.round(kg * 100) / 100 }, { onConflict: "user_id,measured_on" })
        .select("id").single();
      fail(error);
      coachLater(c, data?.id);
      return;
    }
    case "steps": {
      if (!Number.isInteger(op.steps) || op.steps < 0 || op.steps > 200000) throw new BadOp("bad steps");
      fail((await supabase.from("step_logs").upsert(
        { day: okDay(op.day, c.tz), steps: op.steps, source: "manual", updated_at: new Date().toISOString() },
        { onConflict: "user_id,day" },
      )).error);
      return;
    }
    case "stepsDelete":
      fail((await supabase.from("step_logs").delete().eq("day", okDay(op.day, c.tz))).error);
      return;
  }
}
