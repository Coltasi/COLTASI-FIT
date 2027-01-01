import { isUuid } from "@/lib/uuid";
import type { createClient } from "@/lib/supabase/server";
import { addDays, todayIn } from "@/lib/dates";
import { BadOp } from "@/lib/train-ops";
import { clampKcal, clampP, okAmount, okG, optG } from "@/lib/food-shared";
import { cleanRecipe } from "@/lib/dish";
import { isDrinkKind } from "@/lib/drinks";
import { drinkEntry } from "@/lib/offline/food-state";
import type { FoodEntry, FoodOp } from "@/lib/offline/types";

/** The server half of food changes saved on the phone. Throwing keeps the change on the phone to retry. */
type Supa = Awaited<ReturnType<typeof createClient>>;
type Ctx = { supabase: Supa; userId: string; tz: string };

const SOURCES = ["manual", "saved", "barcode", "photo", "text", "drink", "out"];
const fail = (e: { message: string } | null | undefined) => { if (e) throw new Error(e.message); };
const isoOr = (v: unknown) => (typeof v === "string" && !Number.isNaN(Date.parse(v)) && Date.parse(v) <= Date.now() + 5 * 60_000 ? new Date(v).toISOString() : new Date().toISOString());

/** The day the phone said. A change that waited weeks to sync still lands on the day it was eaten. */
function okDay(v: unknown, tz: string) {
  const today = todayIn(tz);
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v) || v > addDays(today, 1) || v < addDays(today, -366)) throw new BadOp("bad day");
  return v;
}

async function insertEntry(c: Ctx, e: FoodEntry, savedId: string | null, drinks: number | null = null) {
  if (!isUuid(e.id)) throw new BadOp("bad id");
  const name = String(e.name ?? "").trim().slice(0, 80);
  if (!name) throw new BadOp("no name");
  fail((await c.supabase.from("food_logs").upsert({
    id: e.id, day: okDay(e.day, c.tz), name, kcal: clampKcal(e.kcal), protein_g: clampP(e.protein_g), carbs_g: optG(e.carbs_g), fat_g: optG(e.fat_g), fiber_g: optG(e.fiber_g),
    portion: e.portion?.slice(0, 24) || null, source: SOURCES.includes(e.source) ? e.source : "manual", saved_food_id: savedId, created_at: isoOr(e.at),
    ...(drinks ? { drinks } : {}),
    ...(e.source === "out" && e.place?.trim() ? { place: e.place.trim().slice(0, 60) } : {}),
  }, { onConflict: "id", ignoreDuplicates: true })).error);
}

const byName = (c: Ctx, name: string) =>
  c.supabase.from("saved_foods").select("id, use_count").ilike("name", name.replace(/[%_\\]/g, "\\$&")).limit(1).maybeSingle();

async function logOne(c: Ctx, op: Extract<FoodOp, { a: "food" }>) {
  const name = String(op.entry?.name ?? "").trim().slice(0, 80);
  if (!name) throw new BadOp("no name");
  const used = isoOr(op.entry.at);
  let savedId: string | null = null;
  if (op.save) {
    const l = op.save.label;
    const row = {
      name, kcal: clampKcal(l.kcal), protein_g: clampP(l.protein_g), carbs_g: optG(l.carbs_g), fat_g: optG(l.fat_g),
      base_g: okG(l.baseG), pack_g: okG(l.packG), unit: l.unit === "ml" ? "ml" : "g", last_amount: okAmount(op.save.amount), last_used: used,
      // Left alone when an older version of the app, which doesn't know about fiber, sends the label.
      ...(l.fiber_g !== undefined ? { fiber_g: optG(l.fiber_g) } : {}),
      // Only a dish sends one. Left out otherwise, so logging it from its label never wipes its ingredients.
      ...(op.save.recipe ? { recipe: cleanRecipe(op.save.recipe) } : {}),
    };
    // Same name already saved: refresh it with the latest label instead of adding a duplicate.
    const { data: old, error } = await byName(c, name);
    fail(error);
    if (old) {
      fail((await c.supabase.from("saved_foods").update({ ...row, use_count: (old.use_count ?? 0) + 1 }).eq("id", old.id)).error);
      savedId = old.id;
    } else {
      if (!isUuid(op.save.id)) throw new BadOp("bad id");
      fail((await c.supabase.from("saved_foods").upsert({ id: op.save.id, ...row, use_count: 1 }, { onConflict: "id" })).error);
      savedId = op.save.id;
    }
  } else if (op.savedId) {
    let hit: { id: string; use_count: number | null } | null = null;
    if (isUuid(op.savedId)) {
      const { data, error } = await c.supabase.from("saved_foods").select("id, use_count").eq("id", op.savedId).maybeSingle();
      fail(error);
      hit = data;
    }
    // The phone's id for a food it saved offline may have been merged into one with the same name.
    if (!hit) hit = (await byName(c, name)).data;
    if (hit) {
      const amount = op.amount == null ? null : okAmount(op.amount);
      await c.supabase.from("saved_foods").update({ use_count: (hit.use_count ?? 0) + 1, last_used: used, ...(amount ? { last_amount: amount } : {}) }).eq("id", hit.id);
      savedId = hit.id;
    }
  }
  await insertEntry(c, op.entry, savedId);
}

/** Saves a food without logging it. */
async function putSaved(c: Ctx, op: Extract<FoodOp, { a: "savedPut" }>) {
  const name = String(op.name ?? "").trim().slice(0, 80);
  if (!name || !op.label) throw new BadOp("no name");
  if (!isUuid(op.id)) throw new BadOp("bad id");
  const l = op.label;
  const row = {
    name, kcal: clampKcal(l.kcal), protein_g: clampP(l.protein_g), carbs_g: optG(l.carbs_g), fat_g: optG(l.fat_g),
    base_g: okG(l.baseG), pack_g: okG(l.packG), unit: l.unit === "ml" ? "ml" : "g", last_amount: okAmount(op.amount), last_used: isoOr(op.at),
    ...(l.fiber_g !== undefined ? { fiber_g: optG(l.fiber_g) } : {}),
  };
  const { data: old, error } = await byName(c, name);
  fail(error);
  fail((old
    ? await c.supabase.from("saved_foods").update(row).eq("id", old.id)
    : await c.supabase.from("saved_foods").upsert({ id: op.id, ...row }, { onConflict: "id" })).error);
}

export async function runFoodOp(c: Ctx, op: FoodOp): Promise<void> {
  if (op.a === "food") return logOne(c, op);
  if (op.a === "foodDrink") {
    const n = Math.round(op.count);
    if (!isDrinkKind(op.kind) || !(n >= 1 && n <= 20)) throw new BadOp("bad drink");
    return insertEntry(c, drinkEntry({ ...op, count: n }), null, n);
  }
  if (op.a === "savedPut") return putSaved(c, op);
  if (op.a === "savedDelete") {
    if (isUuid(op.savedId)) fail((await c.supabase.from("saved_foods").delete().eq("id", op.savedId)).error);
    return;
  }
  for (const e of (Array.isArray(op.edits) ? op.edits : []).slice(0, 200)) {
    if (!isUuid(e.id)) throw new BadOp("bad id");
    if (e.remove) { fail((await c.supabase.from("food_logs").delete().eq("id", e.id)).error); continue; }
    const name = String(e.name ?? "").trim().slice(0, 80);
    if (!name) throw new BadOp("no name");
    fail((await c.supabase.from("food_logs").update({
      name, kcal: clampKcal(e.kcal), protein_g: clampP(e.protein_g), carbs_g: optG(e.carbs_g), fat_g: optG(e.fat_g), day: okDay(e.day, c.tz),
      ...(e.fiber_g !== undefined ? { fiber_g: optG(e.fiber_g) } : {}),
      ...(e.portion !== undefined ? { portion: e.portion?.slice(0, 24) || null } : {}),
    }).eq("id", e.id)).error);
  }
}
