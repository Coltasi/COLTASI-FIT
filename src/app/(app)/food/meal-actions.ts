"use server";

import { revalidatePath } from "next/cache";
import { getContext } from "@/lib/data";
import { addDays, todayIn } from "@/lib/dates";
import { activeBreak, getBreaks } from "@/lib/breaks";
import { getEnergy } from "@/lib/energy";
import { callClaudeDetailed } from "@/lib/coach";
import { logFood, logSaved } from "./actions";
import { bestFirst, ideaTotals, isBreakfastHour, SLACK_G, usualBreakfasts, type Goal, type Idea, type IdeaFood } from "@/lib/meal-idea";

type SavedRow = { id: string; name: string; kcal: number; protein_g: number; carbs_g: number | null; fat_g: number | null; base_g: number | null; last_amount: number | null };

const n = (x: unknown) => (x == null || x === "" ? null : Number.isFinite(Number(x)) ? Number(x) : null);
const r5 = (g: number) => Math.max(5, Math.round(g / 5) * 5);

/**
 * Builds one meal from the user's saved foods (plus a common staple when needed), sized to what's left today:
 * inside the calories left, covering as much of the protein still needed as fits.
 * Haiku only picks foods and grams; every number shown comes from the saved labels.
 */
export async function suggestMeal(avoid: string[], turn = 0): Promise<Idea | { error: string }> {
  const { supabase, today, profile, tz } = await getContext();
  const [{ data: rows }, { data: saved }, breaks, energy] = await Promise.all([
    supabase.from("food_logs").select("kcal, protein_g, carbs_g, fat_g").eq("day", today),
    supabase.from("saved_foods").select("id, name, kcal, protein_g, carbs_g, fat_g, base_g, last_amount").order("use_count", { ascending: false }).limit(80),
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
    maxScale: breakfast ? 1 : 1.5,
  };
  const unknown = (x: { carbs_g: number | null; fat_g: number | null }) => x.carbs_g == null || x.fat_g == null;
  const idea = (parts: IdeaFood[][]): Idea => ({
    parts, goal, eaten, target,
    gaps: (rows ?? []).some(unknown) || parts.some((o) => unknown(o[0].per)),
  });

  // Breakfast is built from what's actually been eaten in the mornings: no AI, nothing invented.
  if (breakfast) {
    const [{ data: labels }, { data: logs }] = await Promise.all([
      supabase.from("saved_foods").select("id, name, kcal, protein_g, carbs_g, fat_g, base_g, last_amount"),
      supabase.from("food_logs").select("day, name, kcal, created_at").gte("day", addDays(today, -90)).order("created_at", { ascending: false }).limit(1000),
    ]);
    // Only entries logged that same morning; a back-filled day says nothing about when it was eaten.
    const clock = new Intl.DateTimeFormat("en-US", { hour: "numeric", hourCycle: "h23", timeZone: tz });
    const mornings = (logs ?? [])
      .filter((l) => todayIn(tz, new Date(l.created_at)) === l.day && isBreakfastHour(Number(clock.format(new Date(l.created_at)))))
      .map((l) => ({ day: l.day as string, name: l.name as string, kcal: Number(l.kcal) }));
    const known = ((labels ?? []) as SavedRow[]).map((f) => savedFood(f, "", 1));
    const combos = usualBreakfasts(known, mornings, aimP);
    const parts = combos.length ? combos[turn % combos.length] : fallbackBreakfast(avoid);
    return idea(bestFirst(parts, goal).parts);
  }

  const foods = ((saved ?? []) as SavedRow[]).filter((f) => !unknown(f));
  const list = foods.map((f) => {
    const per = f.base_g ? `per ${Number(f.base_g)} g` : "per serving";
    const usual = f.last_amount ? ` | usually ${Number(f.last_amount)}${f.base_g ? " g" : " serving"}` : "";
    return `- ${f.name} | ${per}: ${f.kcal} kcal, ${Number(f.protein_g)} g protein${f.carbs_g != null ? `, ${Number(f.carbs_g)} g carbs` : ""}${f.fat_g != null ? `, ${Number(f.fat_g)} g fat` : ""}${usual}`;
  }).join("\n");

  const prompt =
    `Suggest ONE savoury meal (lunch or dinner style, not a snack or dessert) for someone cutting fat while keeping muscle.\n` +
    `Aim: about ${aimK} kcal and at least ${aimP} g protein${kcalLeft != null ? `, never more than ${kcalLeft} kcal` : ""}.\n` +
    (goal.max.fat != null ? `Never more than ${goal.max.fat} g fat.\n` : "") +
    (goal.max.carbs != null ? `Never more than ${goal.max.carbs} g carbs.\n` : "") +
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
  let why: string | null = null;
  ({ text, why } = await callClaudeDetailed({ max_tokens: 1500, messages: [{ role: "user", content: prompt }] }));
  if (!text && !why) why = "empty";
  if (!text) ({ text, why } = await callClaudeDetailed({ max_tokens: 1500, messages: [{ role: "user", content: prompt }] })); // one retry
  let parts = text ? parseParts(text, foods) : [];
  // Record why an idea came from the backup, so failures can be looked into (own rows only).
  await supabase.from("ai_log").insert({ kind: "meal_idea", ok: parts.length > 0, detail: parts.length ? null : (why ?? `unreadable reply: ${(text ?? "").slice(0, 700)}`) });
  // The AI failed or gave nothing usable: build one from the saved foods so there's always an idea.
  if (!parts.length) parts = fallbackMeal(foods, aimK, aimP, avoid);
  if (!parts.length) return { error: "Save a few foods you eat (a protein, a carb) and I can build ideas from them." };

  let best = bestFirst(parts, goal);
  // Still past a limit: see whether a leaner plate from saved foods and staples does better.
  if (best.cost >= 1000) {
    const lean = bestFirst(fallbackMeal(foods, aimK, aimP, avoid), goal);
    if (lean.cost < best.cost) best = lean;
  }
  return idea(best.parts);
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

/** No AI: a real dinner plate. A main protein (your saved one if it's a proper main, else a staple), a starch, and vegetables. */
const MAIN = /chicken|turkey|beef|steak|pork|loin|salmon|tuna|cod|hake|fish|prawn|shrimp|egg|tofu|lentil|mince/i;
const STARCH = /rice|potato|pasta|quinoa|couscous|noodle|bulgur/i;
const NOT_MEAL = /cheese|havarti|ham|pernil|lardon|slice|deli|poulet|pan con tomate|sandwich|sushi|pie|spread|yog|skyr|bar|waffle|choc|honey|jam|butter|mayo|cream|sweet\b(?!.*potato)/i;
const STAPLE_MAINS: IdeaFood[] = [
  { name: "Chicken breast", short: "chicken", savedId: null, unit: "g", amount: 180, per: { kcal: 165, protein_g: 31, carbs_g: 0, fat_g: 3.6, base: 100 } },
  { name: "Salmon fillet", short: "salmon", savedId: null, unit: "g", amount: 160, per: { kcal: 208, protein_g: 20, carbs_g: 0, fat_g: 13, base: 100 } },
  { name: "Lean beef mince (5%)", short: "beef", savedId: null, unit: "g", amount: 170, per: { kcal: 137, protein_g: 21, carbs_g: 0, fat_g: 5, base: 100 } },
  { name: "Turkey breast", short: "turkey", savedId: null, unit: "g", amount: 180, per: { kcal: 135, protein_g: 30, carbs_g: 0, fat_g: 1, base: 100 } },
  { name: "Cod fillet", short: "cod", savedId: null, unit: "g", amount: 200, per: { kcal: 82, protein_g: 18, carbs_g: 0, fat_g: 0.7, base: 100 } },
];
const STAPLE_STARCH: IdeaFood[] = [
  { name: "Basmati rice, cooked", short: "rice", savedId: null, unit: "g", amount: 180, per: { kcal: 130, protein_g: 2.7, carbs_g: 28, fat_g: 0.3, base: 100 } },
  { name: "Baby potatoes", short: "potatoes", savedId: null, unit: "g", amount: 250, per: { kcal: 77, protein_g: 2, carbs_g: 17, fat_g: 0.1, base: 100 } },
  { name: "Wholemeal pasta, cooked", short: "pasta", savedId: null, unit: "g", amount: 180, per: { kcal: 150, protein_g: 6, carbs_g: 29, fat_g: 1, base: 100 } },
  { name: "Sweet potato", short: "sweet potato", savedId: null, unit: "g", amount: 250, per: { kcal: 86, protein_g: 1.6, carbs_g: 20, fat_g: 0.1, base: 100 } },
];
const VEG: IdeaFood[] = [
  { name: "Broccoli", short: "broccoli", savedId: null, unit: "g", amount: 200, per: { kcal: 34, protein_g: 2.8, carbs_g: 7, fat_g: 0.4, base: 100 } },
  { name: "Green beans", short: "green beans", savedId: null, unit: "g", amount: 200, per: { kcal: 31, protein_g: 1.8, carbs_g: 7, fat_g: 0.2, base: 100 } },
  { name: "Roasted peppers and courgette", short: "veg", savedId: null, unit: "g", amount: 250, per: { kcal: 35, protein_g: 1.2, carbs_g: 6, fat_g: 0.8, base: 100 } },
  { name: "Mixed salad", short: "salad", savedId: null, unit: "g", amount: 150, per: { kcal: 20, protein_g: 1.3, carbs_g: 3, fat_g: 0.2, base: 100 } },
];

function fallbackMeal(foods: SavedRow[], aimK: number, aimP: number, avoid: string[] = []): IdeaFood[][] {
  const shown = new Set(avoid.map((a) => a.toLowerCase()));
  const fresh = (xs: IdeaFood[]) => [...xs.filter((f) => !shown.has(f.name.toLowerCase())), ...xs.filter((f) => shown.has(f.name.toLowerCase()))];
  const per100 = foods.filter((f) => f.base_g && Number(f.kcal) > 0 && !NOT_MEAL.test(f.name));
  const savedMains = per100.filter((f) => MAIN.test(f.name) && (Number(f.protein_g) * 4) / Number(f.kcal) >= 0.45).map((f) => savedFood(f, short(f.name), 0));
  const savedStarch = per100.filter((f) => STARCH.test(f.name) && f.carbs_g != null && Number(f.carbs_g) >= 15).map((f) => savedFood(f, short(f.name), 0));
  const mains = fresh(uniq([...savedMains, ...STAPLE_MAINS])).slice(0, 3);
  const starch = fresh(uniq([...savedStarch, ...STAPLE_STARCH])).slice(0, 3);
  const veg = fresh(VEG).slice(0, 3);
  // Main sized to ~55% of the protein aim (the rest comes from the rest of the day); starch fills the calories left.
  const sizeMain = (f: IdeaFood) => ({ ...f, amount: r5(Math.min(250, Math.max(120, (aimP * 0.55 * f.per.base) / Math.max(1, f.per.protein_g)))) });
  const m = mains.map(sizeMain);
  const left = aimK - (m[0].per.kcal * m[0].amount) / m[0].per.base - (veg[0].per.kcal * veg[0].amount) / 100;
  const sizeStarch = (f: IdeaFood) => ({ ...f, amount: f.unit === "g" ? r5(Math.min(300, Math.max(60, (left * f.per.base) / f.per.kcal))) : f.amount });
  return [m, starch.map(sizeStarch), veg];
}

const BREAKFAST_MAINS: IdeaFood[] = [
  { name: "Greek yogurt, 0% fat", short: "yogurt", savedId: null, unit: "g", amount: 250, per: { kcal: 59, protein_g: 10, carbs_g: 3.6, fat_g: 0.4, base: 100 } },
  { name: "Eggs", short: "eggs", savedId: null, unit: "g", amount: 180, per: { kcal: 143, protein_g: 12.6, carbs_g: 0.7, fat_g: 9.5, base: 100 } },
  { name: "Cottage cheese", short: "cottage cheese", savedId: null, unit: "g", amount: 250, per: { kcal: 85, protein_g: 12, carbs_g: 3.5, fat_g: 2, base: 100 } },
];
const BREAKFAST_CARBS: IdeaFood[] = [
  { name: "Oats", short: "oats", savedId: null, unit: "g", amount: 50, per: { kcal: 379, protein_g: 13, carbs_g: 67, fat_g: 6.5, base: 100 } },
  { name: "Wholemeal toast", short: "toast", savedId: null, unit: "g", amount: 80, per: { kcal: 250, protein_g: 11, carbs_g: 43, fat_g: 3.5, base: 100 } },
];
const FRUIT: IdeaFood[] = [
  { name: "Mixed berries", short: "berries", savedId: null, unit: "g", amount: 150, per: { kcal: 45, protein_g: 1, carbs_g: 10, fat_g: 0.3, base: 100 } },
  { name: "Banana", short: "banana", savedId: null, unit: "g", amount: 120, per: { kcal: 89, protein_g: 1.1, carbs_g: 23, fat_g: 0.3, base: 100 } },
];

/** Nothing eaten in the mornings yet: a protein, a breakfast carb and fruit. */
function fallbackBreakfast(avoid: string[] = []): IdeaFood[][] {
  const shown = new Set(avoid.map((a) => a.toLowerCase()));
  const fresh = (xs: IdeaFood[]) => [...xs.filter((f) => !shown.has(f.name.toLowerCase())), ...xs.filter((f) => shown.has(f.name.toLowerCase()))];
  return [fresh(BREAKFAST_MAINS), fresh(BREAKFAST_CARBS), fresh(FRUIT)];
}

function uniq(xs: IdeaFood[]): IdeaFood[] {
  const seen = new Set<string>();
  return xs.filter((x) => { const k = x.short; if (seen.has(k)) return false; seen.add(k); return true; });
}

function short(name: string): string {
  const n = name.toLowerCase();
  for (const k of ["chicken", "turkey", "beef", "salmon", "tuna", "cod", "egg", "pork", "rice", "potato", "pasta", "quinoa", "couscous", "bread", "tortilla", "wrap"]) if (n.includes(k)) return k === "potato" ? (n.includes("sweet") ? "sweet potato" : "potatoes") : k === "egg" ? "eggs" : k;
  return n.split(" ")[0];
}
