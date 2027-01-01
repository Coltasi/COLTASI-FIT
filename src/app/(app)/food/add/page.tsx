import { BackHeader } from "@/components/ui";
import { getContext } from "@/lib/data";
import { addDays } from "@/lib/dates";
import { cleanRecipe } from "@/lib/dish";
import { FOOD_DAYS_BACK } from "@/lib/energy";
import { AddFood } from "./add-food";
import { PhoneWhenOffline } from "../phone-when-offline";

const opt = (v: unknown) => (v == null ? null : Number(v));

export default async function AddFoodPage({ searchParams }: { searchParams: Promise<{ day?: string }> }) {
  const { supabase, today } = await getContext();
  const sp = await searchParams;
  const day = sp.day && /^\d{4}-\d{2}-\d{2}$/.test(sp.day) && sp.day <= today && sp.day >= addDays(today, -FOOD_DAYS_BACK) ? sp.day : today;
  const { data: saved } = await supabase.from("saved_foods").select("id, name, kcal, protein_g, carbs_g, fat_g, fiber_g, base_g, pack_g, unit, last_amount, recipe").order("last_used", { ascending: false, nullsFirst: false }).order("name").limit(300);
  return (
    <main className="screen">
      <BackHeader href={day === today ? "/food" : `/food?day=${day}`} label="Food" eyebrow={day === today ? "Today" : day} title="Add food" />
      <PhoneWhenOffline to={`/food/live?view=add&day=${day}`} />
      <AddFood day={day} back={day === today ? "/food" : `/food?day=${day}`}
        saved={((saved ?? []) as { id: string; name: string; kcal: number; protein_g: number; carbs_g: number | null; fat_g: number | null; fiber_g: number | null; base_g: number | null; pack_g: number | null; unit: string | null; last_amount: number | null; recipe: unknown }[]).map((s) => ({
          id: s.id, name: s.name, lastAmount: s.last_amount == null ? null : Number(s.last_amount), recipe: cleanRecipe(s.recipe),
          label: { kcal: Number(s.kcal), protein_g: Number(s.protein_g), carbs_g: opt(s.carbs_g), fat_g: opt(s.fat_g), fiber_g: opt(s.fiber_g), baseG: opt(s.base_g), packG: opt(s.pack_g), unit: s.unit === "ml" ? "ml" : "g" },
        }))} />
    </main>
  );
}
