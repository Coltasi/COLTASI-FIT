import { NextResponse } from "next/server";
import { getContext } from "@/lib/data";
import { addDays } from "@/lib/dates";
import { latestMeals } from "@/lib/eating-out";
import { cleanRecipe } from "@/lib/dish";
import type { FoodKit } from "@/lib/offline/food-state";

const DAYS = 14;
const opt = (v: unknown) => (v == null ? null : Number(v));

/** The phone's food copy: saved foods, the last two weeks of entries and today's targets. */
export async function GET() {
  const { supabase, today, profile } = await getContext();
  const from = addDays(today, -(DAYS - 1));
  const [saved, logs, outs] = await Promise.all([
    supabase.from("saved_foods").select("id, name, kcal, protein_g, carbs_g, fat_g, fiber_g, base_g, pack_g, unit, last_amount, recipe").order("last_used", { ascending: false, nullsFirst: false }).order("name").limit(300),
    supabase.from("food_logs").select("id, day, name, kcal, protein_g, carbs_g, fat_g, fiber_g, place, portion, source, saved_food_id, created_at").gte("day", from).lte("day", today).order("created_at"),
    supabase.from("food_logs").select("id, place, name, kcal, protein_g, carbs_g, fat_g, fiber_g, created_at").eq("source", "out").not("place", "is", null).order("created_at", { ascending: false }).limit(300),
  ]);
  // Never hand the phone an empty copy because a query failed.
  if (saved.error || logs.error || outs.error) return NextResponse.json({ error: "unavailable" }, { status: 503 });
  const kit: FoodKit = {
    from,
    saved: (saved.data ?? []).map((s) => ({
      id: s.id, name: s.name, lastAmount: opt(s.last_amount), recipe: cleanRecipe(s.recipe),
      label: { kcal: Number(s.kcal), protein_g: Number(s.protein_g), carbs_g: opt(s.carbs_g), fat_g: opt(s.fat_g), fiber_g: opt(s.fiber_g), baseG: opt(s.base_g), packG: opt(s.pack_g), unit: s.unit === "ml" ? "ml" : "g" },
    })),
    entries: (logs.data ?? []).map((r) => ({
      id: r.id, day: r.day, name: r.name, kcal: Number(r.kcal), protein_g: Number(r.protein_g), carbs_g: opt(r.carbs_g), fat_g: opt(r.fat_g), fiber_g: opt(r.fiber_g), place: r.place,
      portion: r.portion, source: r.source, at: r.created_at, savedId: r.saved_food_id,
    })),
    outs: latestMeals((outs.data ?? []).map((m) => ({
      id: m.id, place: m.place as string, name: m.name, at: m.created_at, kcal: Number(m.kcal), protein_g: Number(m.protein_g),
      carbs_g: Number(m.carbs_g ?? 0), fat_g: Number(m.fat_g ?? 0), fiber_g: opt(m.fiber_g),
    }))),
    targets: {
      kcal: profile.target_kcal ?? null,
      protein: profile.protein_g ?? null, carbs: profile.carbs_g ?? null, fat: profile.fat_g ?? null,
    },
  };
  return NextResponse.json(kit, { headers: { "cache-control": "no-store" } });
}
