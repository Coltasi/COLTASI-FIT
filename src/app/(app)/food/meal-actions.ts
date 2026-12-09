"use server";

import { revalidatePath } from "next/cache";
import { getContext } from "@/lib/data";
import { activeBreak, getBreaks } from "@/lib/breaks";
import { getEnergy } from "@/lib/energy";
import { callClaude } from "@/lib/coach";
import { logFood, logSaved } from "./actions";
import { ideaTotals, type Idea, type IdeaFood } from "@/lib/meal-idea";

type SavedRow = { id: string; name: string; kcal: number; protein_g: number; carbs_g: number | null; fat_g: number | null; base_g: number | null; last_amount: number | null };

const n = (x: unknown) => (x == null || x === "" ? null : Number.isFinite(Number(x)) ? Number(x) : null);
const r5 = (g: number) => Math.max(5, Math.round(g / 5) * 5);

/**
 * Builds one meal from the user's saved foods (plus a common staple when needed), sized to what's left today:
 * inside the calories left, covering as much of the protein still needed as fits.
 * Haiku only picks foods and grams; every number shown comes from the saved labels.
 */
export async function suggestMeal(avoid: string[]): Promise<Idea | { error: string }> {
  const { supabase, today, profile, tz } = await getContext();
  const [{ data: rows }, { data: saved }, breaks, energy] = await Promise.all([
    supabase.from("food_logs").select("kcal, protein_g").eq("day", today),
    supabase.from("saved_foods").select("id, name, kcal, protein_g, carbs_g, fat_g, base_g, last_amount").order("use_count", { ascending: false }).limit(80),
    getBreaks(supabase),
    getEnergy(supabase, today, profile.sex, profile.target_rate_kg_week == null ? null : Number(profile.target_rate_kg_week), profile.burn_kcal ?? null),
  ]);
  const eaten = (rows ?? []).reduce((s, r) => s + Number(r.kcal), 0);
  const eatenP = (rows ?? []).reduce((s, r) => s + Number(r.protein_g), 0);
  const brk = activeBreak(breaks, today);
  const tK = brk ? (energy.tdee ? Math.round(energy.tdee) : profile.tdee_kcal ?? null) : profile.target_kcal ?? null;
  const tP = profile.protein_g ?? null;
  const kcalLeft = tK != null ? Math.round(tK - eaten) : null;
  const proteinLeft = tP != null ? Math.max(0, Math.round(tP - eatenP)) : null;
  if (kcalLeft != null && kcalLeft < 150) return { error: "You're at your calories for today. Nothing more to plan." };

  const hour = Number(new Intl.DateTimeFormat("en-US", { hour: "numeric", hourCycle: "h23", timeZone: tz }).format(new Date()));
  // Before late afternoon there's usually another meal after this one, so take roughly half of what's left.
  const lastMeal = hour >= 17;
  const aimK = kcalLeft == null ? 700 : Math.round(lastMeal ? kcalLeft * 0.9 : Math.min(kcalLeft * 0.55, 1000));
  const aimP = proteinLeft == null ? 50 : Math.round(lastMeal ? proteinLeft : proteinLeft * 0.55);

  const foods = (saved ?? []) as SavedRow[];
  const list = foods.map((f) => {
    const per = f.base_g ? `per ${Number(f.base_g)} g` : "per serving";
    const usual = f.last_amount ? ` | usually ${Number(f.last_amount)}${f.base_g ? " g" : " serving"}` : "";
    return `- ${f.name} | ${per}: ${f.kcal} kcal, ${Number(f.protein_g)} g protein${f.carbs_g != null ? `, ${Number(f.carbs_g)} g carbs` : ""}${f.fat_g != null ? `, ${Number(f.fat_g)} g fat` : ""}${usual}`;
  }).join("\n");

  const prompt =
    `Suggest ONE savoury meal (lunch or dinner style, not a snack or dessert) for someone cutting fat while keeping muscle.\n` +
    `Aim: about ${aimK} kcal and at least ${aimP} g protein${kcalLeft != null ? `, never more than ${kcalLeft} kcal` : ""}.\n` +
    `Build it from 2 to 4 parts (e.g. a protein, a carb, vegetables). Use the foods they've saved below wherever they fit a real meal; ` +
    `you may add a common staple they haven't saved (e.g. broccoli, rice, salmon) when the saved list can't make a proper meal, giving typical values per 100 g as eaten.\n` +
    `For each part give 2 or 3 options that could replace each other, best first.\n` +
    (avoid.length ? `Don't repeat these meals: ${avoid.slice(-6).join("; ")}.\n` : "") +
    `\nSaved foods:\n${list || "(none yet)"}\n\n` +
    `Reply with ONLY JSON: {"parts":[[{"food": exact saved name or a new food name, "short": 1-2 word lowercase name for a meal title, ` +
    `"amount": grams (or servings for foods listed per serving), "new_per100": null for a saved food, else {"kcal","protein_g","carbs_g","fat_g"} per 100 g}]]}`;

  let text: string | null = null;
  try { text = await callClaude({ max_tokens: 900, messages: [{ role: "user", content: prompt }] }); } catch {}
  const m = text?.match(/\{[\s\S]*\}/);
  if (!m) return { error: "Couldn't come up with an idea right now. Try again in a moment." };

  const byName = new Map(foods.map((f) => [f.name.trim().toLowerCase(), f]));
  let parts: IdeaFood[][] = [];
  try {
    const j = JSON.parse(m[0]);
    parts = (Array.isArray(j.parts) ? j.parts : []).slice(0, 4).map((opts: unknown[]) =>
      (Array.isArray(opts) ? opts : []).slice(0, 3).map((o): IdeaFood | null => {
        const x = o as Record<string, unknown>;
        const name = String(x.food ?? "").trim().slice(0, 80);
        const amount = n(x.amount);
        if (!name || amount == null || amount <= 0) return null;
        const short = String(x.short ?? name).trim().toLowerCase().slice(0, 24) || name.toLowerCase();
        const s = byName.get(name.toLowerCase());
        if (s) {
          const unit = s.base_g ? "g" : "serving";
          return { name: s.name, short, savedId: s.id, unit, amount: unit === "g" ? r5(Math.min(amount, 800)) : Math.min(4, Math.max(0.5, Math.round(amount * 2) / 2)),
            per: { kcal: Number(s.kcal), protein_g: Number(s.protein_g), carbs_g: s.carbs_g == null ? null : Number(s.carbs_g), fat_g: s.fat_g == null ? null : Number(s.fat_g), base: s.base_g ? Number(s.base_g) : 1 } };
        }
        const p = (x.new_per100 ?? null) as Record<string, unknown> | null;
        const kcal = n(p?.kcal), protein = n(p?.protein_g);
        if (!p || kcal == null || protein == null || kcal > 900 || protein > 100) return null;
        return { name, short, savedId: null, unit: "g", amount: r5(Math.min(amount, 800)),
          per: { kcal: Math.round(kcal), protein_g: protein, carbs_g: n(p.carbs_g), fat_g: n(p.fat_g), base: 100 } };
      }).filter((f): f is IdeaFood => f != null)
    ).filter((opts: IdeaFood[]) => opts.length > 0);
  } catch {}
  if (parts.length < 2) return { error: "Couldn't come up with an idea right now. Try again in a moment." };

  // Never over the calories left: trim the gram amounts evenly if the picks overshoot.
  if (kcalLeft != null) {
    const t = ideaTotals(parts.map((o) => o[0]));
    if (t.kcal > kcalLeft) {
      const f = kcalLeft / t.kcal;
      parts = parts.map((opts) => opts.map((o) => o.unit === "g" ? { ...o, amount: r5(o.amount * f) } : o));
    }
  }
  return { parts, kcalLeft, proteinLeft };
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
        carbs_g: r1(f.per.carbs_g), fat_g: r1(f.per.fat_g), portion: `${Math.round(f.amount)} g`, source: "text" });
      if (r.error) return r;
    }
  }
  revalidatePath("/", "layout");
  return { error: null };
}
