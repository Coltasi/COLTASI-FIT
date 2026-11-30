import { BackHeader } from "@/components/ui";
import { getContext } from "@/lib/data";
import { HabitsTrend } from "../habits-trend";

export default async function HabitsPage() {
  const { supabase, today, profile } = await getContext();
  return (
    <main className="screen" style={{ gap: 22 }}>
      <BackHeader href="/progress" label="Progress" title="Habits" />
      <HabitsTrend supabase={supabase} today={today} kcalTarget={profile.target_kcal ?? null} tdee={profile.tdee_kcal ?? null} proteinTarget={profile.protein_g ?? null} />
    </main>
  );
}
