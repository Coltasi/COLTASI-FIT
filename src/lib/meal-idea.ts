/** One food in a meal idea. Nutrition is per `base` units (100 g or 100 ml, or one serving when unit is "serving"). */
export type IdeaFood = {
  name: string; short: string; amount: number; unit: "g" | "ml" | "serving";
  savedId: string | null;
  per: { kcal: number; protein_g: number; carbs_g: number | null; fat_g: number | null; fiber_g?: number | null; base: number };
};
export type Macros = { kcal: number; fat: number; carbs: number; protein: number };
/**
 * What a meal should respect. `max` is the hard line (calories left; fat and carbs left plus 5 g),
 * `aim` is this meal's share of the day. A null means there's no target for it.
 */
export type Goal = {
  max: { kcal: number | null; fat: number | null; carbs: number | null };
  aim: Macros;
  /** Largest portion allowed, as a multiple of the listed grams. */
  maxScale: number;
};
/** A meal idea: each part is a list of options, the first shown; Swap cycles through the rest. */
export type Idea = {
  title: string;
  parts: IdeaFood[][];
  goal: Goal;
  eaten: Macros;
  target: { kcal: number | null; fat: number | null; carbs: number | null; protein: number | null };
  /** Something logged today has no fat or carbs saved, so those totals run low. */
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

/** Fills {0}, {1} in a dish title with the foods currently on the plate. */
export function dishTitle(title: string, foods: IdeaFood[]): string {
  const t = title.replace(/\{(\d)\}/g, (_, i) => foods[Number(i)]?.short ?? "");
  return t.charAt(0).toUpperCase() + t.slice(1);
}

export function ideaTotals(parts: IdeaFood[]): Macros {
  const t = exact(parts);
  return { kcal: Math.round(t.kcal), fat: Math.round(t.fat), carbs: Math.round(t.carbs), protein: Math.round(t.protein) };
}

const SCALES = [0.5, 0.625, 0.75, 0.875, 1, 1.125, 1.25, 1.375, 1.5];
const scaled = (f: IdeaFood, s: number): number =>
  f.unit === "g" ? Math.max(5, Math.round((f.amount * s) / 5) * 5) : f.unit === "ml" ? Math.max(10, Math.round((f.amount * s) / 10) * 10) : Math.max(0.5, Math.round(f.amount * s * 2) / 2);

/** Lower is better. Going past a hard line costs far more than missing protein, which costs more than changing portions. */
function cost(t: Macros, g: Goal) {
  const over = (v: number, max: number | null, step: number) => (max == null ? 0 : Math.max(0, v - max) / step);
  const hard = over(t.kcal, g.max.kcal, 25) + over(t.fat, g.max.fat, 2) + over(t.carbs, g.max.carbs, 4);
  return hard * 1000
    + Math.max(0, g.aim.protein - t.protein) * 10 + Math.max(0, t.protein - g.aim.protein * 1.05)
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
