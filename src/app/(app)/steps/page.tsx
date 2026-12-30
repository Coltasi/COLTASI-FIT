import { BackHeader } from "@/components/ui";
import { getContext } from "@/lib/data";
import { addDays } from "@/lib/dates";
import { getSteps } from "@/lib/steps";
import { StepsScreen } from "./steps-screen";

/** Steps: the picked day as the hero with a one-row input, then one chart. Tap a bar to edit that day. */
export default async function StepsPage({ searchParams }: { searchParams: Promise<{ d?: string }> }) {
  const { supabase, today } = await getContext();
  const { d } = await searchParams;
  const rows = await getSteps(supabase, today, 400);
  const initialDay = d && /^\d{4}-\d{2}-\d{2}$/.test(d) && d <= today && d >= addDays(today, -60) ? d : today;

  return (
    <main className="screen" style={{ gap: 20 }}>
      <BackHeader toTab href="/" label="Today" title="Steps" />
      <StepsScreen key={initialDay} data={rows} today={today} initialDay={initialDay} />
    </main>
  );
}
