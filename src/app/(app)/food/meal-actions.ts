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
    `Make it ${STYLES[Math.floor(Math.random() * STYLES.length)]}.\n` +
    (avoid.length ? `This is another idea after earlier ones: build it around different foods than these: ${avoid.slice(-12).join(", ")}.\n` : "") +
    `\nSaved foods:\n${list || "(none yet)"}\n\n` +
    `Reply with JSON only, in exactly this shape (one inner list per part, options inside it):\n` +
    `{"parts":[[{"food":"Chicken breast","short":"chicken","amount":180,"new_per100":null},{"food":"Turkey breast","short":"turkey","amount":180,"new_per100":{"kcal":135,"protein_g":30,"carbs_g":0,"fat_g":1}}],` +
    `[{"food":"Basmati rice","short":"rice","amount":150,"new_per100":{"kcal":130,"protein_g":3,"carbs_g":28,"fat_g":0.3}}]]}\n` +
    `"food" is a saved food's exact name, or a new food with "new_per100" filled in. "amount" is grams, or servings for foods listed per serving.`;

  let text: string | null = null;
  try { text = await callClaude({ max_tokens: 1500, messages: [{ role: "user", content: prompt }] }); } catch {}
  let parts = text ? parseParts(text, foods) : [];
  // The AI failed or gave nothing usable: build one from the saved foods so there's always an idea.
  if (!parts.length) parts = fallbackMeal(foods, aimK, aimP, avoid);
  if (!parts.length) return { error: "Save a few foods you eat for lunch or dinner (a protein, a carb) and I can build ideas from them." };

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

/** A different kind of meal each time "Another idea" is tapped, so ideas don't converge on one plate. */
const STYLES = ["a simple plate (protein, carb, vegetables)", "a bowl", "a wrap or sandwich", "a big salad", "a stir-fry", "a soup or stew", "an omelette or egg-based meal"];

const norm = (x: string) => x.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();

function savedFood(s: SavedRow, short: string, amount: number): IdeaFood {
  const unit = s.base_g ? "g" : "serving";
  return { name: s.name, short, savedId: s.id, unit, amount: unit === "g" ? r5(Math.min(amount, 800)) : Math.min(4, Math.max(0.5, Math.round(amount * 2) / 2)),
    per: { kcal: Number(s.kcal), protein_g: Number(s.protein_g), carbs_g: s.carbs_g == null ? null : Number(s.carbs_g), fat_g: s.fat_g == null ? null : Number(s.fat_g), base: s.base_g ? Number(s.base_g) : 1 } };
}

/** Reads the AI's reply leniently: fenced or not, parts as lists or as {options: [...]}, near-miss food names. */
function parseParts(text: string, foods: SavedRow[]): IdeaFood[][] {
  const start = text.indexOf("{"), end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return [];
  let j: Record<string, unknown>;
  try { j = JSON.parse(text.slice(start, end + 1)); } catch { return []; }
  const exact = new Map(foods.map((f) => [norm(f.name), f]));
  const find = (name: string) => exact.get(norm(name)) ?? foods.find((f) => { const a = norm(f.name), b = norm(name); return a.length > 3 && b.length > 3 && (a.includes(b) || b.includes(a)); });
  const rawParts = Array.isArray(j.parts) ? j.parts : [];
  const out = rawParts.slice(0, 4).map((part: unknown) => {
    const opts = Array.isArray(part) ? part : part && typeof part === "object" && Array.isArray((part as { options?: unknown[] }).options) ? (part as { options: unknown[] }).options : part ? [part] : [];
    return opts.slice(0, 3).map((o): IdeaFood | null => {
      const x = (o ?? {}) as Record<string, unknown>;
      const name = String(x.food ?? x.name ?? "").trim().slice(0, 80);
      const amount = n(x.amount ?? x.grams);
      if (!name || amount == null || amount <= 0) return null;
      const short = String(x.short ?? name).trim().toLowerCase().slice(0, 24) || name.toLowerCase();
      const s = find(name);
      if (s) return savedFood(s, short, amount);
      const p = (x.new_per100 ?? x.per100 ?? null) as Record<string, unknown> | null;
      const kcal = n(p?.kcal), protein = n(p?.protein_g ?? p?.protein);
      if (!p || kcal == null || protein == null || kcal > 900 || protein > 100) return null;
      return { name, short, savedId: null, unit: "g", amount: r5(Math.min(amount, 800)),
        per: { kcal: Math.round(kcal), protein_g: protein, carbs_g: n(p.carbs_g ?? p.carbs), fat_g: n(p.fat_g ?? p.fat), base: 100 } };
    }).filter((f): f is IdeaFood => f != null);
  }).filter((opts: IdeaFood[]) => opts.length > 0);
  return ideaTotals(out.map((o) => o[0])).kcal >= 150 ? out : [];
}

/** No AI: a lean protein from the saved foods sized for the protein aim, a carb for the rest, and greens. */
function fallbackMeal(foods: SavedRow[], aimK: number, aimP: number, avoid: string[] = []): IdeaFood[][] {
  // Rotate: foods already shown go to the back, so each tap leads with a different protein and carb.
  const shown = new Set(avoid.map((a) => a.toLowerCase()));
  const fresh = (xs: SavedRow[]) => [...xs.filter((f) => !shown.has(f.name.toLowerCase())), ...xs.filter((f) => shown.has(f.name.toLowerCase()))];
  const per100 = foods.filter((f) => f.base_g && Number(f.kcal) > 0);
  const sweet = /honey|choc|jam|banana|berr|kiwi|clementine|yog|skyr|whey|butter|mayo|cream|spread|waffle|shot/i;
  const protein = fresh(per100.filter((f) => !sweet.test(f.name) && (Number(f.protein_g) * 4) / Number(f.kcal) >= 0.45)).slice(0, 3);
  const carb = fresh(per100.filter((f) => !sweet.test(f.name) && f.carbs_g != null && (Number(f.carbs_g) * 4) / Number(f.kcal) >= 0.55 && Number(f.kcal) >= 80)).slice(0, 3);
  if (!protein.length) return [];
  const pGrams = Math.min(300, (aimP * 100) / Math.max(1, Number(protein[0].protein_g)));
  const parts: IdeaFood[][] = [protein.map((f) => savedFood(f, f.name.split(" ")[0].toLowerCase(), Math.min(300, (aimP * 100) / Math.max(1, Number(f.protein_g)))))];
  const left = aimK - (Number(protein[0].kcal) * pGrams) / 100 - 70;
  if (carb.length && left > 120) parts.push(carb.map((f) => savedFood(f, f.name.split(" ")[0].toLowerCase(), (left * 100) / Number(f.kcal))));
  const greens: IdeaFood[] = [
    { name: "Broccoli", short: "broccoli", savedId: null, unit: "g", amount: 200, per: { kcal: 34, protein_g: 2.8, carbs_g: 7, fat_g: 0.4, base: 100 } },
    { name: "Mixed salad", short: "salad", savedId: null, unit: "g", amount: 150, per: { kcal: 20, protein_g: 1.3, carbs_g: 3, fat_g: 0.2, base: 100 } },
    { name: "Green beans", short: "green beans", savedId: null, unit: "g", amount: 200, per: { kcal: 31, protein_g: 1.8, carbs_g: 7, fat_g: 0.2, base: 100 } },
  ];
  parts.push([...greens.filter((g) => !shown.has(g.name.toLowerCase())), ...greens.filter((g) => shown.has(g.name.toLowerCase()))]);
  return parts;
}
