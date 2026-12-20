import { NextResponse } from "next/server";
import { getContext } from "@/lib/data";
import { addDays } from "@/lib/dates";
import { activeBreak, getBreaks } from "@/lib/breaks";
import type { FoodKit } from "@/lib/offline/food-state";

const DAYS = 14;
const opt = (v: unknown) => (v == null ? null : Number(v));

/** The phone's food copy: saved foods, the last two weeks of entries and today's targets. */
export async function GET() {
  const { supabase, today, profile } = await getContext();
  const from = addDays(today, -(DAYS - 1));
  const [saved, logs, breaks] = await Promise.all([
    supabase.from("saved_foods").select("id, name, kcal, protein_g, carbs_g, fat_g, base_g, pack_g, unit, last_amount").order("last_used", { ascending: false, nullsFirst: false }).order("name").limit(300),
    supabase.from("food_logs").select("id, day, name, kcal, protein_g, carbs_g, fat_g, portion, source, saved_food_id, created_at").gte("day", from).lte("day", today).order("created_at"),
    getBreaks(supabase),
  ]);
  // Never hand the phone an empty copy because a query failed.
  if (saved.error || logs.error) return NextResponse.json({ error: "unavailable" }, { status: 503 });
  const kit: FoodKit = {
    from,
    saved: (saved.data ?? []).map((s) => ({
      id: s.id, name: s.name, lastAmount: opt(s.last_amount),
      label: { kcal: Number(s.kcal), protein_g: Number(s.protein_g), carbs_g: opt(s.carbs_g), fat_g: opt(s.fat_g), baseG: opt(s.base_g), packG: opt(s.pack_g), unit: s.unit === "ml" ? "ml" : "g" },
    })),
    entries: (logs.data ?? []).map((r) => ({
      id: r.id, day: r.day, name: r.name, kcal: Number(r.kcal), protein_g: Number(r.protein_g), carbs_g: opt(r.carbs_g), fat_g: opt(r.fat_g),
      portion: r.portion, source: r.source, at: r.created_at, savedId: r.saved_food_id,
    })),
    targets: {
      kcal: (activeBreak(breaks, today) ? profile.tdee_kcal : null) ?? profile.target_kcal ?? null,
      protein: profile.protein_g ?? null, carbs: profile.carbs_g ?? null, fat: profile.fat_g ?? null,
    },
  };
  return NextResponse.json(kit, { headers: { "cache-control": "no-store" } });
}
