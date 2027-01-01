import Link from "next/link";
import { PageHeader } from "@/components/ui";
import { AskBox } from "./coach/ask-box";
import { HabitsSection } from "./mind/habits/habits-section";
import { getHabits } from "./mind/habits/load";
import { CheckFloat } from "./check-float";
import { habitsLeft } from "@/lib/habits";
import { StoicCard } from "./stoic-card";
import { stoicFor } from "@/lib/stoic";
import { EVENING_COLS, eveningDone, type EveningRow } from "@/lib/mind";
import { InstallCard } from "@/components/install-card";
import { IconChevron } from "@/components/icons";
import { getContext } from "@/lib/data";
import { fmtDate } from "@/lib/dates";
import type { Num } from "@/lib/rows";
import { getOnTrack } from "@/lib/on-track-data";
import { STEP_GOAL, proteinHit } from "@/lib/rules";

/** Today: the verdict, the Stoic line, today's bars, then habit trends. The check-in floats on top while it's due. Workouts live on Train. */
export default async function OverviewPage() {
  const { supabase, today, profile, tz } = await getContext();
  // Every query at once: one round trip to the database.
  const [{ data: stepToday }, { data: foodRows }, { data: mindToday }, { count: stackCount }, { count: tickCount }, { data: eveRow }, habits, track] = await Promise.all([
    supabase.from("step_logs").select("steps").eq("day", today).maybeSingle(),
    supabase.from("food_logs").select("kcal, protein_g").eq("day", today),
    supabase.from("mind_checkins").select("day").eq("day", today).maybeSingle(),
    supabase.from("stack_items").select("id", { count: "exact", head: true }).is("stopped_on", null),
    supabase.from("stack_ticks").select("item_id", { count: "exact", head: true }).eq("day", today),
    supabase.from("mind_evenings").select(EVENING_COLS).eq("day", today).maybeSingle(),
    getHabits(supabase, today),
    getOnTrack(supabase, today, profile),
  ]);
  const localHour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", hourCycle: "h23" }).format(new Date()));
  // From 17:00 the evening check-in floats here instead of the morning one. Habits are part of it.
  const evening = localHour >= 17;
  const eveDone = eveningDone(eveRow as EveningRow | null);
  const habLeft = habitsLeft(habits, today);
  const food = (foodRows ?? []) as { kcal: number; protein_g: Num }[];
  const foodKcal = food.reduce((s, r) => s + Number(r.kcal), 0);
  const foodProtein = food.reduce((s, r) => s + Number(r.protein_g), 0);
  const tProt = profile.protein_g ?? null;

  // Morning check-in: mood and supplements. Sleep comes from Garmin.
  const checkLeft = [!mindToday ? "mood" : null, (tickCount ?? 0) < (stackCount ?? 0) ? "supplements" : null].filter((c): c is string => !!c);
  const firstName = (profile.display_name ?? "").trim().split(/\s+/)[0] || null;
  // Bars: green only once the target is hit, otherwise the bar's own colour.
  const steps = stepToday?.steps == null ? null : Number(stepToday.steps);
  const pct = (v: number, max: number) => Math.max(0, Math.min(100, Math.round((v / max) * 100)));
  const bars: { href: string; label: string; value: string; pct: number; color: string }[] = [];
  if (tProt) bars.push({ href: "/food", label: "Protein", value: `${Math.round(foodProtein)} / ${tProt} g`, pct: pct(foodProtein, tProt), color: proteinHit(foodProtein, tProt) ? "var(--jade)" : "var(--rust)" });
  const kTarget = profile.target_kcal;
  if (kTarget) {
    const left = Math.round(kTarget - foodKcal);
    bars.push({ href: "/food", label: "Calories", value: left >= 0 ? `${left.toLocaleString("en-US")} left` : `${Math.abs(left).toLocaleString("en-US")} over`, pct: pct(foodKcal, kTarget), color: left >= 0 ? "var(--navy-fill)" : "var(--crimson)" });
  }
  bars.push({ href: "/steps", label: "Steps", value: `${(steps ?? 0).toLocaleString("en-US")} / ${STEP_GOAL.toLocaleString("en-US")}`, pct: pct(steps ?? 0, STEP_GOAL), color: (steps ?? 0) >= STEP_GOAL ? "var(--jade)" : "var(--kingfisher)" });

  const cap = (x: string) => x[0].toUpperCase() + x.slice(1);
  const check = evening
    ? { due: !eveDone || habLeft > 0, title: "Evening check-in", href: "/mind#evening", status: eveDone ? `${habLeft} habit${habLeft === 1 ? "" : "s"} left` : habLeft ? "How today went, plus habits" : "How today went" }
    : { due: checkLeft.length > 0, title: "Morning check-in", href: "/checkin", status: `${cap(checkLeft.join(" and ") || "done")}` };

  return (
    <main className="screen" style={{ gap: 24 }}>
      <PageHeader gear aboveGap={14} above={fmtDate(today)} title={firstName ? `Hello, ${firstName}` : "Hello"} />

      {/* The answer only. The score and the numbers behind it live on Progress. */}
      {track ? (
        <Link prefetch={false} href="/progress" className="card" style={{ padding: 16, display: "flex", alignItems: "center", gap: 14, color: "var(--navy)", textDecoration: "none" }}>
          <span style={{ flex: 1, minWidth: 0 }}>
            <span className="disp" style={{ display: "block", fontSize: 22, lineHeight: 1.2, color: track.verdict.good == null ? undefined : track.verdict.good ? "var(--pill-good-fg)" : "var(--bad-text)" }}>
              {track.verdict.good == null ? track.verdict.title : track.verdict.good ? "You're on track" : "Not on track yet"}
            </span>
            <span style={{ display: "block", fontSize: 16, lineHeight: 1.4, color: "var(--muted)", marginTop: 4 }}>{track.verdict.short}</span>
          </span>
          <IconChevron />
        </Link>
      ) : null}

      <StoicCard line={stoicFor(today)} />

      <InstallCard />

      <section aria-label="Today so far" style={{ display: "grid", gap: 8 }}>
        {bars.map((b) => (
          <Link key={b.label} prefetch={false} href={b.href as never} aria-label={`${b.label}: ${b.value}`}
            style={{ display: "grid", gap: 8, alignContent: "center", minHeight: 52, color: "var(--navy)", textDecoration: "none" }}>
            <span style={{ display: "flex", justifyContent: "space-between", gap: 12, fontSize: 17, fontWeight: 700 }}><span>{b.label}</span><span>{b.value}</span></span>
            <span aria-hidden style={{ display: "block", height: 14, borderRadius: 7, background: "var(--track)", overflow: "hidden" }}>
              <span style={{ display: "block", width: `${b.pct}%`, height: "100%", background: b.color }} />
            </span>
          </Link>
        ))}
      </section>

      {habits.length ? <HabitsSection habits={habits} today={today} compact /> : null}

      {check.due ? <CheckFloat key={check.title} id={`${today}:${evening ? "evening" : "morning"}`} href={check.href} title={check.title} status={check.status} evening={evening} /> : null}
      <AskBox />
    </main>
  );
}
