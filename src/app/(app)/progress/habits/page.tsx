import { BackHeader } from "@/components/ui";
import { getContext } from "@/lib/data";
import { HabitsTrend } from "../habits-trend";
import type { HabitKey } from "../habits-chart";

export default async function HabitsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const [{ supabase, today, profile }, { tab }] = await Promise.all([getContext(), searchParams]);
  const initialTab = tab === "sleep" || tab === "steps" || tab === "food" ? (tab as HabitKey) : undefined;
  return (
    <main className="screen" style={{ gap: 22 }}>
      <BackHeader href="/progress" label="Progress" title="Habits" />
      <HabitsTrend supabase={supabase} today={today} kcalTarget={profile.target_kcal ?? null} tdee={profile.tdee_kcal ?? null} proteinTarget={profile.protein_g ?? null} initialTab={initialTab} />
    </main>
  );
}
