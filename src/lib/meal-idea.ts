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

/** Foods that don't belong at breakfast, whether saved or suggested. */
const NOT_BREAKFAST = /\b(cod|hake|tuna|beef|steak|pork|loin|mince|lentils?|rice(?![ -](cake|pudding))|pasta|potato(es)?|quinoa|couscous|noodles?|broccoli|curry|stew|sushi|chicken breast|turkey breast|salmon fillet)\b/i;
export const fitsBreakfast = (name: string) => !NOT_BREAKFAST.test(name);
