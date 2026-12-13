/** One food in a meal idea. Nutrition is per `base` units (100 g, or one serving when unit is "serving"). */
export type IdeaFood = {
  name: string; short: string; amount: number; unit: "g" | "serving";
  savedId: string | null;
  per: { kcal: number; protein_g: number; carbs_g: number | null; fat_g: number | null; base: number };
};
export type Macros = { kcal: number; fat: number; carbs: number; protein: number };
/**
 * What a meal should respect. `max` is the hard line (calories left; fat and carbs left plus 5 g),
 * `aim` is this meal's share of the day. A null means there's no target for it.
 */
export type Goal = {
  max: { kcal: number | null; fat: number | null; carbs: number | null };
  aim: Macros;
  /** 1 keeps usual breakfast amounts as the ceiling. */
  maxScale: number;
};
/** A meal idea: each part is a list of options, the first shown; Swap cycles through the rest. */
export type Idea = {
  parts: IdeaFood[][];
  goal: Goal;
  eaten: Macros;
  target: { kcal: number | null; fat: number | null; carbs: number | null; protein: number | null };
  /** Something logged today, or in this idea's foods, has no fat or carbs saved, so those totals run low. */
  gaps: boolean;
};

/** How far fat or carbs may run past the day's target. */
export const SLACK_G = 5;

function exact(parts: IdeaFood[]): Macros {
  const t = { kcal: 0, fat: 0, carbs: 0, protein: 0 };
  for (const f of parts) {
    const k = f.amount / f.per.base;
    t.kcal += f.per.kcal * k; t.fat += (f.per.fat_g ?? 0) * k; t.carbs += (f.per.carbs_g ?? 0) * k; t.protein += f.per.protein_g * k;
  }
  return t;
}

export function ideaTotals(parts: IdeaFood[]): Macros {
  const t = exact(parts);
  return { kcal: Math.round(t.kcal), fat: Math.round(t.fat), carbs: Math.round(t.carbs), protein: Math.round(t.protein) };
}

const SCALES = [0.5, 0.625, 0.75, 0.875, 1, 1.125, 1.25, 1.375, 1.5];
const scaled = (f: IdeaFood, s: number): number =>
  f.unit === "g" ? Math.max(5, Math.round((f.amount * s) / 5) * 5) : Math.max(0.5, Math.round(f.amount * s * 2) / 2);

/** Lower is better. Going past a hard line costs far more than missing protein, which costs more than changing portions. */
function cost(t: Macros, g: Goal) {
  const over = (v: number, max: number | null, step: number) => (max == null ? 0 : Math.max(0, v - max) / step);
  const hard = over(t.kcal, g.max.kcal, 25) + over(t.fat, g.max.fat, 2) + over(t.carbs, g.max.carbs, 4);
  return hard * 1000
    + Math.max(0, g.aim.protein - t.protein) * 10
    + Math.max(0, t.kcal - g.aim.kcal * 1.1) / 10 + Math.max(0, g.aim.kcal * 0.75 - t.kcal) / 10
    + Math.max(0, t.fat - g.aim.fat) / 2 + Math.max(0, t.carbs - g.aim.carbs) / 4;
}

/** Sizes one plate so it fits the goal as well as these foods can. */
export function fitPlate(foods: IdeaFood[], goal: Goal): { foods: IdeaFood[]; cost: number } {
  const choices = foods.map((f) => {
    const seen = new Set<number>();
    return SCALES.filter((s) => s <= goal.maxScale).flatMap((s) => {
      const amount = scaled(f, s);
      if (seen.has(amount)) return [];
      seen.add(amount);
      return [{ amount, m: exact([{ ...f, amount }]), drift: Math.abs(s - 1) * 8 }];
    });
  });
  let best = foods.map((f) => f.amount), bestCost = Infinity;
  const walk = (i: number, t: Macros, drift: number, amounts: number[]) => {
    if (i === choices.length) {
      const c = cost(t, goal) + drift;
      if (c < bestCost) { bestCost = c; best = amounts; }
      return;
    }
    for (const o of choices[i]) {
      walk(i + 1, { kcal: t.kcal + o.m.kcal, fat: t.fat + o.m.fat, carbs: t.carbs + o.m.carbs, protein: t.protein + o.m.protein }, drift + o.drift, [...amounts, o.amount]);
    }
  };
  walk(0, { kcal: 0, fat: 0, carbs: 0, protein: 0 }, 0, []);
  return { foods: foods.map((f, i) => ({ ...f, amount: best[i] })), cost: bestCost };
}

/** Puts the best-fitting option of every part first, so the idea opens on the plate that fits. */
export function bestFirst(parts: IdeaFood[][], goal: Goal): { parts: IdeaFood[][]; cost: number } {
  let best = parts.map(() => 0), bestCost = Infinity;
  const walk = (pick: number[]) => {
    if (pick.length === parts.length) {
      // A small nudge towards the order the options came in.
      const c = fitPlate(pick.map((j, i) => parts[i][j]), goal).cost + pick.reduce((a, j) => a + j, 0);
      if (c < bestCost) { bestCost = c; best = pick; }
      return;
    }
    parts[pick.length].forEach((_, j) => walk([...pick, j]));
  };
  walk([]);
  return { parts: parts.map((o, i) => [o[best[i]], ...o.filter((_, j) => j !== best[i])]), cost: bestCost };
}

/** Which of calories, fat and carbs end the day past the line. */
export function overs(eaten: Macros, meal: Macros, target: Idea["target"]) {
  const past = (k: "kcal" | "fat" | "carbs", slack: number) => target[k] != null && Math.round(eaten[k] + meal[k]) > target[k]! + slack;
  return { kcal: past("kcal", 0), fat: past("fat", SLACK_G), carbs: past("carbs", SLACK_G) };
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
