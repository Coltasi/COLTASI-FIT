// COPY of src/lib/plate.ts, made by npm run sync:email. Don't edit it here.
/**
 * Nutrition: what the food log says about the last couple of weeks, with no AI calls.
 * Every food is judged by how much protein it gives per 100 kcal (bigger is better on a cut).
 * Self-contained on purpose: the weekly email runs a copy (npm run sync:email).
 */

export type PlateRow = { id: string; day: string; name: string; kcal: number | string; protein_g: number | string | null; carbs_g: number | string | null; fat_g: number | string | null; source?: string | null };
export type Swap = { name: string; kcal: number; per100: number; swap: string | null; swapPer100: number | null };
export type Best = { name: string; per100: number };
export type Check = { id: string; day: string; name: string; kcal: number; adds: number };
export type Plate = { coach: string; short: string; swaps: Swap[]; best: Best[]; checks: Check[]; fullDays: number };

/** Low-protein foods he eats, each with a swap and that swap's typical protein per 100 kcal (from common labels). */
const RULES: { re: RegExp; label: string; swap: string | null; per100: number | null }[] = [
  { re: /peanut|nut butter|almond butter|crema de cacahuete/, label: "Peanut butter", swap: "PB powder", per100: 13 },
  { re: /cashew|almond|pistachio|walnut|hazelnut|macadamia|\bnuts?\b|anacardo|almendra/, label: "Nuts", swap: "edamame", per100: 10 },
  { re: /mayo|mayonesa|aioli|alioli/, label: "Mayonnaise", swap: "Greek yogurt sauce", per100: 15 },
  { re: /butter|beurre|mantequilla/, label: "Butter", swap: null, per100: null },
  { re: /chocolate|chocolonely|nutella|\bchoco/, label: "Chocolate", swap: "a protein bar", per100: 10 },
  { re: /chorizo|salami|fuet|sausage|salchich|bacon|sobrasada/, label: "Chorizo and sausage", swap: "turkey breast slices", per100: 20 },
  { re: /crisps|chips|patatas fritas/, label: "Crisps", swap: "protein crisps", per100: 10 },
  { re: /cookie|biscuit|galleta|pastry|cake|donut|muffin/, label: "Sweets and pastries", swap: "a HiPro yogurt", per100: 15 },
];

/** Healthy fats aren't nagged about even though they carry little protein. */
const LEAVE_ALONE = /olive oil|aceite|avocado|aguacate|salmon|sardine|egg/;

/**
 * Swap candidate: under 6 g protein per 100 kcal AND either mostly fat (half its calories or more) or a known junk food.
 * Carbs like bread, potatoes, rice and fruit are never flagged: they fuel training, and a cut that's already short
 * on calories doesn't need fewer of them. Best protein: 10 g or more per 100 kcal.
 */
const LOW = 6, HIGH = 10;
/** A food has to add real calories over the window before it's worth a swap (about 150 kcal a week). */
const MIN_KCAL = 300;
const FULL_DAY = 1000;

const n = (v: number | string | null | undefined) => (v == null || v === "" ? null : Number(v));
const clean = (s: string) => s.replace(/\(.*?\)/g, "").replace(/\b\d+(\.\d+)?\s?(g|gr|ml|kg|x)\b/gi, "").replace(/\s+/g, " ").trim();
const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const r50 = (x: number) => Math.round(x / 50) * 50;
const fmt = (x: number) => Math.round(x).toLocaleString("en-US");

export function analyzePlate(rows: PlateRow[], o: { today: string; targetKcal: number | null; targetProtein: number | null }): Plate {
  const foods = rows.filter((r) => r.source !== "drink" && Number(r.kcal) > 0);

  // Group by food: low-protein foods that match a rule are grouped under the rule (both peanut butters are one row).
  type G = { name: string; kcal: number; protein: number; fatKcal: number; logs: number; rule: (typeof RULES)[number] | null; last: string };
  const groups = new Map<string, G>();
  for (const r of foods) {
    const name = cap(clean(r.name)) || r.name;
    const low = name.toLowerCase();
    const k = Number(r.kcal), p = n(r.protein_g) ?? 0;
    // A rule only catches the low-protein version (a peanut-butter flavoured protein yogurt isn't peanut butter).
    const rule = LEAVE_ALONE.test(low) || (p / k) * 100 >= LOW ? null : RULES.find((x) => x.re.test(low)) ?? null;
    const key = rule ? `rule:${rule.label}` : low;
    const g = groups.get(key) ?? { name: rule ? rule.label : name, kcal: 0, protein: 0, fatKcal: 0, logs: 0, rule, last: "" };
    g.kcal += k; g.protein += p; g.fatKcal += 9 * (n(r.fat_g) ?? 0); g.logs++;
    if (!rule && r.day >= g.last) { g.name = name; g.last = r.day; }
    groups.set(key, g);
  }
  const per100 = (g: G) => (g.kcal > 0 ? (g.protein / g.kcal) * 100 : 0);

  const swaps: Swap[] = [...groups.values()]
    .filter((g) => g.kcal >= MIN_KCAL && per100(g) < LOW && !LEAVE_ALONE.test(g.name.toLowerCase()) && (g.rule != null || g.fatKcal >= g.kcal * 0.5))
    .sort((a, b) => b.kcal - a.kcal).slice(0, 3)
    .map((g) => ({ name: g.name, kcal: Math.round(g.kcal), per100: Math.round(per100(g)), swap: g.rule?.swap ?? null, swapPer100: g.rule?.per100 ?? null }));

  const best: Best[] = [...groups.values()]
    .filter((g) => g.logs >= 2 && per100(g) >= HIGH)
    .sort((a, b) => b.protein - a.protein).slice(0, 3)
    .map((g) => ({ name: g.name, per100: Math.round(per100(g)) }));

  // Entries whose macros can't be right: fat, carbs and protein add up to far more (or less) than the calories.
  const checks: Check[] = foods.flatMap((r) => {
    const f = n(r.fat_g), c = n(r.carbs_g), p = n(r.protein_g), k = Number(r.kcal);
    if (f == null || c == null || p == null || k < 30) return [];
    const adds = Math.round(9 * f + 4 * c + 4 * p);
    return adds > k * 1.5 + 40 || adds < k * 0.5 - 40 ? [{ id: r.id, day: r.day, name: cap(clean(r.name)) || r.name, kcal: Math.round(k), adds }] : [];
  }).sort((a, b) => (a.day < b.day ? 1 : -1))
    .filter((c, i, all) => all.findIndex((x) => x.name === c.name) === i).slice(0, 2);

  // Full days only (today isn't over yet).
  const byDay = new Map<string, { k: number; p: number }>();
  for (const r of foods) {
    if (r.day >= o.today) continue;
    const t = byDay.get(r.day) ?? { k: 0, p: 0 };
    t.k += Number(r.kcal); t.p += n(r.protein_g) ?? 0;
    byDay.set(r.day, t);
  }
  const full = [...byDay.values()].filter((d) => d.k >= FULL_DAY);
  // The Coach suggests real food to add, not a powder.
  const food = best.find((b) => !/whey|powder|shake|isolate/i.test(b.name)) ?? null;
  const { coach, short } = coachLine(full, o.targetKcal, o.targetProtein, swaps[0] ?? null, food);
  return { coach, short, swaps, best, checks, fullDays: full.length };
}

function coachLine(full: { k: number; p: number }[], tK: number | null, tP: number | null, s: Swap | null, b: Best | null): { coach: string; short: string } {
  if (full.length < 3) return { coach: "Log a few full days and the Coach will show you what to change.", short: "Log full days to see what to change" };
  const avg = full.reduce((t, d) => t + d.k, 0) / full.length;
  const proteinOk = tP ? full.filter((d) => d.p >= tP * 0.95).length >= Math.ceil(full.length / 2) : true;
  const add = b ? `another portion of ${b.name.toLowerCase()}` : "a protein-heavy meal";
  const ease = s ? `, and go easy on the ${s.name.toLowerCase()}` : "";
  const swapIt = s?.swap ? `Swap ${s.name.toLowerCase()} for ${s.swap}` : null;
  if (!tK) return { coach: swapIt ? `${swapIt}. It's the easiest protein upgrade in your log.` : "Set a calorie target in Settings so the Coach can judge your days.", short: swapIt ?? "Set a calorie target" };
  const gap = tK - avg;
  if (gap >= 300 && proteinOk) return {
    coach: `You're about ${fmt(r50(gap))} kcal under target most days, and in a cut that's where muscle goes. Add ${add} each day${ease}.`,
    short: `Eat about ${fmt(r50(gap))} kcal more a day`,
  };
  if (gap >= 300) return {
    coach: `You're under on calories and protein most days. One more portion of ${b ? b.name.toLowerCase() : "chicken or skyr"} a day fixes both.`,
    short: "Short on calories and protein",
  };
  if (gap <= -150) return {
    coach: `You're about ${fmt(r50(-gap))} kcal over target most days. ${swapIt ? `${swapIt}: it's the easiest cut.` : "Drop one snack a day."}`,
    short: swapIt ?? `About ${fmt(r50(-gap))} kcal over a day`,
  };
  if (!proteinOk) return {
    coach: `Calories are on target but protein isn't. ${swapIt ? `${swapIt} to close the gap.` : "Add a shake or skyr on the short days."}`,
    short: "Protein is short",
  };
  return {
    coach: `Calories and protein are where they should be.${swapIt ? ` For an easy upgrade: ${swapIt.charAt(0).toLowerCase()}${swapIt.slice(1)}.` : " Keep eating like this."}`,
    short: swapIt ?? "Calories and protein on target",
  };
}
