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

