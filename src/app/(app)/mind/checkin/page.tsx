import { BackHeader } from "@/components/ui";
import { getContext } from "@/lib/data";
import { fmtDay } from "@/lib/dates";
import type { CheckInRow } from "@/lib/mind";
import { CheckInForm } from "./checkin-form";

export default async function CheckInPage() {
  const { supabase, today } = await getContext();
  const { data } = await supabase.from("mind_checkins")
    .select("day, mood, energy, anxiety, depression, appetite, sex_drive, breathwork, journaling, side_effects, notes")
    .eq("day", today).maybeSingle();
  return (
    <main className="screen no-tabs">
      <BackHeader href="/mind" label="Mind" eyebrow={`Mind · ${fmtDay(today)}`} title="Check-in" />
      <CheckInForm day={today} initial={(data as CheckInRow | null) ?? null} />
    </main>
  );
}
