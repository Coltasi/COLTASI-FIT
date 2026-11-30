import { NavRow, PageHeader } from "@/components/ui";
import { getContext, getProgram } from "@/lib/data";
import { addDays, fmtShort, weekStartOf } from "@/lib/dates";
import { signed, unit, w } from "@/lib/units";
import { onPace, trendRate } from "@/lib/coach";
import { dayTotals } from "@/lib/energy";

/** Progress hub: one line per area, each with a green (on track) or red (off track) dot. Tap for the detail. */
export default async function ProgressPage() {
  const { supabase, today, units, profile } = await getContext();
  const since = addDays(today, -120);
  const wk = weekStartOf(today);
  const [{ data: wi }, { data: sc }, { count: weekDone }, program, { data: food }, { data: mind }, { data: lastLift }] = await Promise.all([
    supabase.from("weigh_ins").select("measured_on, weight_kg").gte("measured_on", since).order("measured_on"),
    supabase.from("scans").select("scanned_on, weight_kg").gte("scanned_on", since).order("scanned_on"),
    supabase.from("sessions").select("id", { count: "exact", head: true }).eq("status", "done").gte("session_date", wk),
    getProgram(supabase),
    supabase.from("food_logs").select("day, kcal, protein_g").gte("day", addDays(today, -7)).lt("day", today),
    supabase.from("mind_checkins").select("day").order("day", { ascending: false }).limit(1),
    supabase.from("sessions").select("session_date").eq("status", "done").order("session_date", { ascending: false }).limit(1),
  ]);

  // Body: weight trend against the target rate.
  const pts = [
    ...((wi ?? []) as { measured_on: string; weight_kg: number | string }[]).map((r) => ({ measured_on: r.measured_on, weight_kg: Number(r.weight_kg) })),
    ...((sc ?? []) as { scanned_on: string; weight_kg: number | string | null }[]).filter((r) => r.weight_kg != null).map((r) => ({ measured_on: r.scanned_on, weight_kg: Number(r.weight_kg) })),
  ].sort((a, b) => (a.measured_on < b.measured_on ? -1 : 1));
  const latest = pts.at(-1);
  const target = profile.target_rate_kg_week == null ? null : Number(profile.target_rate_kg_week);
  const rate = trendRate(pts, today);
  const paced = onPace(rate, target);
  const conv = (kg: number) => (units === "imperial" ? kg * 2.20462 : kg);

  // Workouts: done this week against where you should be by today.
  const splitDays = program.filter((d) => d.program === "split").length || 4;
  const dow = new Date(today + "T12:00:00Z").getUTCDay();
  const expected = Math.floor((splitDays * dow) / 7);
  const done = weekDone ?? 0;

  // Habits: full food days in the last 7 that landed within 100 kcal of target.
  const days = dayTotals((food ?? []) as { day: string; kcal: number; protein_g: number }[]).filter((d) => d.kcal >= 1000);
  const kT = profile.target_kcal ?? null;
  const onTarget = kT ? days.filter((d) => d.kcal <= kT + 100).length : null;

  const lastMind = ((mind ?? []) as { day: string }[])[0]?.day ?? null;
  const lastWorkout = ((lastLift ?? []) as { session_date: string }[])[0]?.session_date ?? null;

  return (
    <main className="screen" style={{ gap: 22 }}>
      <PageHeader gear title="Progress" sub="Green is on track. Red needs a look." />
      <div className="navlist">
        <NavRow href="/progress/body" title="Body"
          sub={rate != null ? `${signed(conv(rate))} ${unit(units)} a week lately` : "Weigh-ins, scans and body comp"}
          value={latest ? `${w(latest.weight_kg, units)} ${unit(units)}` : undefined}
          dot={paced == null ? undefined : paced ? "ok" : "bad"} />
        <NavRow href="/progress/lifting" title="Strength"
          sub={lastWorkout ? `Last lifted ${fmtShort(lastWorkout)}` : "Your lifts and best sets"} />
        <NavRow href="/train/history" title="Workouts"
          sub={`${done} of ${splitDays} done this week`}
          dot={done >= expected ? "ok" : "bad"} />
        <NavRow href="/progress/habits" title="Habits"
          sub={onTarget != null ? `${onTarget} of the last 7 days on your calorie target` : "Sleep, steps and food"}
          dot={onTarget == null ? undefined : onTarget >= 5 ? "ok" : "bad"} />
        <NavRow href="/mind" title="Mind"
          sub={lastMind ? `Last check-in ${lastMind === today ? "today" : fmtShort(lastMind)}` : "Mood, energy and how you feel"}
          dot={lastMind == null ? undefined : lastMind >= addDays(today, -1) ? "ok" : "bad"} />
      </div>
    </main>
  );
}
