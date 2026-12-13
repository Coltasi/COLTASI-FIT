/** One food in a meal idea. Nutrition is per `base` units (100 g, or one serving when unit is "serving"). */
export type IdeaFood = {
  name: string; short: string; amount: number; unit: "g" | "serving";
  savedId: string | null;
  per: { kcal: number; protein_g: number; carbs_g: number | null; fat_g: number | null; base: number };
};
/** A meal idea: each part is a list of options, the first shown; Swap cycles through the rest. */
export type Idea = { parts: IdeaFood[][]; kcalLeft: number | null; proteinLeft: number | null };

export function ideaTotals(parts: IdeaFood[]) {
  let kcal = 0, protein = 0;
  for (const f of parts) { const k = f.amount / f.per.base; kcal += f.per.kcal * k; protein += f.per.protein_g * k; }
  return { kcal: Math.round(kcal), protein: Math.round(protein) };
}


/** Breakfast ideas until noon on the phone's clock; lunch and dinner ideas from noon on. */
export const isBreakfastHour = (hour: number) => hour < 12;

/** A food eaten on a given morning, and the label it was logged from. */
export type MorningLog = { day: string; name: string; kcal: number };
export type BreakfastFood = Omit<IdeaFood, "short" | "amount">;

type Kind = "whey" | "porridge" | "yogurt" | "eggs" | "coffee" | "bread" | "spread" | "sweet" | "fruit";
// First match wins, so "HiPRO Blueberry Yogurt" is a yogurt and "Lingonberry Jam" is a jam.
const KINDS: [Kind, RegExp, string][] = [
  ["whey", /whey|protein powder/i, "whey"],
  ["porridge", /porridge|\boats?\b|granola|muesli/i, "porridge"],
  ["yogurt", /yog|yaourt|skyr|highprotein/i, "yogurt"],
  ["eggs", /\beggs?\b/i, "eggs"],
  ["coffee", /caf[eé]|coffee|latte|cappuccino/i, "coffee"],
  ["bread", /bread|\bpan\b|toast|bagel|tortilla|wrap|croissant/i, "bread"],
  ["spread", /ricotta|cream cheese|philadelphia|peanut butter|almond butter|butter|beurre/i, "spread"],
  ["sweet", /honey|\bjam\b|syrup/i, "honey"],
  ["fruit", /berr|banana|kiwi|apple|\bpear\b|clementine|orange|mango|melon|peach|grape/i, "fruit"],
];
const COMBOS: Kind[][] = [
  ["yogurt", "whey", "fruit", "fruit"],
  ["eggs", "bread", "coffee"],
  ["bread", "spread", "sweet", "yogurt"],
  ["porridge", "whey", "fruit"],
];

const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

/**
 * Breakfasts made only from foods eaten on at least two mornings, at the usual amount. Each slot lists the foods most
 * often eaten alongside the first one first, so Swap stays within real habits. Best protein fit comes first.
 */
export function usualBreakfasts(foods: BreakfastFood[], logs: MorningLog[], aimProtein: number): IdeaFood[][][] {
  const byName = new Map(foods.map((f) => [f.name.toLowerCase(), f]));
  const eaten = new Map<string, Map<string, number>>(); // food -> morning -> amount
  for (const l of logs) {
    const key = l.name.toLowerCase(), f = byName.get(key);
    if (!f || !(f.per.kcal > 0) || !(l.kcal > 0)) continue;
    const days = eaten.get(key) ?? new Map<string, number>();
    days.set(l.day, (days.get(l.day) ?? 0) + (l.kcal / f.per.kcal) * f.per.base);
    eaten.set(key, days);
  }
  const usual = [...eaten].filter(([, days]) => days.size >= 2).flatMap(([key, days]) => {
    const f = byName.get(key)!, k = KINDS.find(([, re]) => re.test(f.name));
    if (!k) return [];
    const m = median([...days.values()]);
    const amount = f.unit === "g" ? Math.max(5, Math.round(m / 5) * 5) : Math.max(0.5, Math.round(m * 2) / 2);
    return [{ kind: k[0], days, food: { ...f, short: k[2], amount } as IdeaFood }];
  }).sort((a, b) => b.days.size - a.days.size);

  const combos = COMBOS.flatMap(([lead, ...rest]) => {
    const leads = usual.filter((u) => u.kind === lead);
    if (!leads.length) return [];
    const with1 = (u: (typeof usual)[number]) => [...u.days.keys()].filter((d) => leads[0].days.has(d)).length;
    const parts = [leads.slice(0, 3).map((u) => u.food)];
    rest.forEach((kind, i) => {
      const all = usual.filter((u) => u.kind === kind).sort((a, b) => with1(b) - with1(a));
      // Two fruit slots share the fruits between them, so they never show the same one.
      const n = rest.filter((k) => k === kind).length, nth = rest.slice(0, i).filter((k) => k === kind).length;
      const opts = all.filter((_, j) => j % n === nth).slice(0, 3).map((u) => u.food);
      if (opts.length) parts.push(opts);
    });
    return parts.length > 1 ? [parts] : [];
  });
  const miss = (c: IdeaFood[][]) => Math.abs(ideaTotals(c.map((o) => o[0])).protein - aimProtein);
  return combos.sort((a, b) => miss(a) - miss(b));
}
