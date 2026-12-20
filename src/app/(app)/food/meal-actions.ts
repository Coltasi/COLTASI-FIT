"use server";

import { revalidatePath } from "next/cache";
import { getContext } from "@/lib/data";
import { activeBreak, getBreaks } from "@/lib/breaks";
import { getEnergy } from "@/lib/energy";
import { logFood, logSaved } from "./actions";
import { pickDish } from "@/lib/meal-dishes";
import { isBreakfastHour, SLACK_G, type Goal, type Idea, type IdeaFood } from "@/lib/meal-idea";

/** One dish from the dish list, sized to what's left today: inside the calories left, covering as much of the protein still needed as fits. */
export async function suggestMeal(seen: string[]): Promise<Idea | { error: string }> {
  const { supabase, today, profile, tz } = await getContext();
  const [{ data: rows }, breaks, energy] = await Promise.all([
    supabase.from("food_logs").select("kcal, protein_g, carbs_g, fat_g").eq("day", today),
    getBreaks(supabase),
    getEnergy(supabase, today, profile.sex, profile.target_rate_kg_week == null ? null : Number(profile.target_rate_kg_week), profile.burn_kcal ?? null),
  ]);
  const sum = (k: "kcal" | "protein_g" | "carbs_g" | "fat_g") => (rows ?? []).reduce((s, r) => s + Number(r[k] ?? 0), 0);
  const eaten = { kcal: sum("kcal"), fat: sum("fat_g"), carbs: sum("carbs_g"), protein: sum("protein_g") };
  const brk = activeBreak(breaks, today);
  const tK = brk ? (energy.tdee ? Math.round(energy.tdee) : profile.tdee_kcal ?? null) : profile.target_kcal ?? null;
  const target = { kcal: tK, fat: profile.fat_g ?? null, carbs: profile.carbs_g ?? null, protein: profile.protein_g ?? null };
  const left = (k: "kcal" | "fat" | "carbs" | "protein") => (target[k] == null ? null : Math.max(0, Math.round(target[k]! - eaten[k])));
  const kcalLeft = left("kcal"), proteinLeft = left("protein"), fatLeft = left("fat"), carbsLeft = left("carbs");
  if (kcalLeft != null && kcalLeft < 150) return { error: "You're at your calories for today. Nothing more to plan." };

  const hour = Number(new Intl.DateTimeFormat("en-US", { hour: "numeric", hourCycle: "h23", timeZone: tz }).format(new Date()));
  const breakfast = isBreakfastHour(hour);
  // Breakfast leaves lunch and dinner to come; before late afternoon there's usually one more meal; after that it's the last.
  const lastMeal = hour >= 17;
  const aimK = kcalLeft == null ? (breakfast ? 500 : 700) : Math.round(breakfast ? Math.min(kcalLeft * 0.3, 700) : lastMeal ? kcalLeft * 0.9 : Math.min(kcalLeft * 0.55, 1000));
  const aimP = proteinLeft == null ? (breakfast ? 35 : 50) : Math.round(breakfast ? proteinLeft * 0.3 : lastMeal ? proteinLeft : proteinLeft * 0.55);
  const share = breakfast ? 0.3 : lastMeal ? 1 : 0.55;
  const goal: Goal = {
    max: { kcal: kcalLeft, fat: fatLeft == null ? null : fatLeft + SLACK_G, carbs: carbsLeft == null ? null : carbsLeft + SLACK_G },
    aim: { kcal: aimK, protein: aimP, fat: fatLeft == null ? 25 : fatLeft * share, carbs: carbsLeft == null ? 70 : carbsLeft * share },
    maxScale: breakfast ? 1.25 : 1.5,
  };
  const dish = pickDish(breakfast, goal, seen);
  const gaps = (rows ?? []).some((r) => r.carbs_g == null || r.fat_g == null);
  return { title: dish.title, parts: dish.parts, goal, eaten, target, gaps };
}

/** Logs every food in the chosen idea as its own entry: saved foods by their label, new ones as typed-in entries. */
export async function logIdea(foods: IdeaFood[]): Promise<{ error: string | null }> {
  const { today } = await getContext();
  for (const f of foods.slice(0, 6)) {
    if (f.savedId) {
      const r = await logSaved(f.savedId, today, f.amount);
      if (r.error) return r;
    } else {
      const k = f.amount / f.per.base;
      const r1 = (x: number | null) => (x == null ? null : Math.round(x * k * 10) / 10);
      const r = await logFood({ day: today, name: f.name, kcal: Math.round(f.per.kcal * k), protein_g: r1(f.per.protein_g) ?? 0,
        carbs_g: r1(f.per.carbs_g), fat_g: r1(f.per.fat_g), portion: `${Math.round(f.amount)} ${f.unit === "ml" ? "ml" : "g"}`, source: "text" });
      if (r.error) return r;
    }
  }
  revalidatePath("/", "layout");
  return { error: null };
}

