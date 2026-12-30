import Link from "next/link";
import { PageHeader } from "@/components/ui";
import { AskBox } from "./coach/ask-box";
import { TodayLog } from "./today-log";
import { HabitsSection } from "./mind/habits/habits-section";
import { getHabits } from "./mind/habits/load";
import { StoicCard } from "./stoic-card";
import { stoicFor } from "@/lib/stoic";
import { EVENING_COLS, eveningDone, type EveningRow } from "@/lib/mind";
import { InstallCard } from "@/components/install-card";
import { IconChevron } from "@/components/icons";
import { getContext, getProgram, getWeekState } from "@/lib/data";
import { addDays, daysBetween, fmtDate } from "@/lib/dates";
import { isWeighDay } from "@/lib/weigh";
import { startSession } from "./train/actions";
import { PhoneStartForm } from "@/components/phone-start";
import { getOwed, owedFor, SKIP_LABEL } from "@/lib/owed";
import type { Num, NightRow } from "@/lib/rows";
import { pepTalk } from "@/lib/pep";
import { breakLabel } from "@/lib/breaks";
import { getEnergy } from "@/lib/energy";
import { dayOffStatus, type SkipDayReason } from "@/lib/skip-day";
import { FULL_DAY_KCAL, SLEEP_GOAL_H, STEP_GOAL, proteinHit } from "@/lib/rules";
import { changeLine, ON_TRACK } from "@/lib/score";
import { getScore } from "@/lib/score-data";

/** Today: Stoic line, the workout with the Coach's line inside it, the check-in while it's due, then today's bars. */
export default async function OverviewPage() {
  const { supabase, today, units, profile, tz } = await getContext();
  const programP = getProgram(supabase);
  // The week strip runs Sunday to Saturday.
  const sunday = addDays(today, -new Date(today + "T12:00:00Z").getUTCDay());
  // Start every independent query at once: one round trip to the database instead of four.
  const stepsP = Promise.all([
    supabase.from("step_logs").select("steps").eq("day", today).maybeSingle(),
    getEnergy(supabase, today, profile.sex, profile.target_rate_kg_week == null ? null : Number(profile.target_rate_kg_week), profile.burn_kcal ?? null),
  ]);
  // For the Coach's pep talk: yesterday's food, drink-free days, and where the goals stand.
  const pepP = Promise.all([
    supabase.from("food_logs").select("day, kcal, protein_g").gte("day", addDays(today, -7)).lt("day", today),
    supabase.from("food_logs").select("day").eq("source", "drink").order("day", { ascending: false }).limit(1),
    supabase.from("food_logs").select("day").order("day").limit(1),
    supabase.from("scans").select("scanned_on, weight_kg, body_fat_pct").order("scanned_on", { ascending: false }).limit(1),
    supabase.from("weigh_ins").select("measured_on, weight_kg").order("measured_on", { ascending: false }).limit(1),
  ]);
  const mindP = Promise.all([
    supabase.from("mind_checkins").select("day").eq("day", today).maybeSingle(),
    supabase.from("stack_items").select("id", { count: "exact", head: true }).is("stopped_on", null),
    supabase.from("stack_ticks").select("item_id", { count: "exact", head: true }).eq("day", today),
    supabase.from("mind_evenings").select(EVENING_COLS).gt("day", addDays(today, -7)).lte("day", today),
    supabase.from("skipped_days").select("day_name, reason").eq("day", today).maybeSingle(),
  ]);
  const habitsP = getHabits(supabase, today);
  const scoreP = getScore(supabase, today, { kcal: profile.target_kcal ?? null, protein: profile.protein_g ?? null });
  const [week, { data: read }, { data: sleeps }, { data: weekSessions }, owedAll, { data: lastBefore }, { data: foodRows }] = await Promise.all([
    getWeekState(supabase, today, programP),
    supabase.from("coach_reads").select("kind, created_at, signals").order("created_at", { ascending: false }).limit(1),
    supabase.from("sleep_logs").select("night_of, hours, wake_feeling, flags, note").gte("night_of", addDays(today, -7)).order("night_of"),
    supabase.from("sessions").select("session_date").eq("status", "done").gte("session_date", sunday),
    getOwed(supabase, today),
    supabase.from("sessions").select("session_date").eq("status", "done").gte("session_date", addDays(today, -400)).lt("session_date", today).order("session_date", { ascending: false }).limit(1),
    supabase.from("food_logs").select("kcal, protein_g").eq("day", today),
  ]);
  const [{ data: stepToday }, energy] = await stepsP;
  const [{ data: recentFood }, { data: lastDrink }, { data: firstFood }, { data: lastScan }, { data: lastWeigh }] = await pepP;
  const [{ data: mindToday }, { count: stackCount }, { count: tickCount }, { data: eveRows }, { data: skipRow }] = await mindP;
  const score = await scoreP;
  const habits = await habitsP;
  const skip = skipRow as { day_name: string | null; reason: SkipDayReason } | null;
  // Evening check-in shows on Today from 17:00 local, and stays for the evening so the Coach's reply shows too.
  const evenings = (eveRows ?? []) as EveningRow[];
  const eveToday = evenings.find((e) => e.day === today) ?? null;
  const localHour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", hourCycle: "h23" }).format(new Date()));
  // After 17:00 the Check-in button on Today opens the evening check-in instead of the morning one.
  const evening = localHour >= 17;
  const eveDone = eveningDone(eveToday);
  const food = (foodRows ?? []) as { kcal: number; protein_g: Num }[];
  const foodKcal = food.reduce((s, r) => s + Number(r.kcal), 0);
  const foodProtein = food.reduce((s, r) => s + Number(r.protein_g), 0);
  const night = addDays(today, -1);
  const nights = (sleeps ?? []) as NightRow[];
  const lastNight = nights.find((s) => s.night_of === night);
  const latest = read?.[0];
  const day = week.nextDay;
  const brk = week.brk;
  const weekCount = (weekSessions ?? []).length;

  // A finished session today (custom or kettlebell included) counts as today's workout.
  const doneToday = !week.inProgress && week.doneToday.length ? week.doneToday : null;

  // Skipped lifts that suit the next workout: the Coach reminds you before you start.
  const owed = !week.inProgress && !doneToday && day ? owedFor(owedAll, day.name, day.exercises.map((x) => x.name)) : [];
  const owedNote = owed.length ? (
    <p style={{ fontSize: 17, lineHeight: 1.45, color: "var(--on-navy)", fontWeight: 600 }}>
      {owed.length === 1
        ? `You still owe ${owed[0].name} from ${owed[0].from} (skipped, ${SKIP_LABEL[owed[0].reason]}). Fit it into ${day!.name} today: tap Add once you start.`
        : `You still owe ${owed.length} skipped lifts: ${owed.map((o) => o.name).join(", ")}. Add them once you start ${day!.name}.`}
    </p>
  ) : null;


  const yest = addDays(today, -1);
  const kcalByDay = new Map<string, { kcal: number; protein: number }>();
  for (const r of (recentFood ?? []) as { day: string; kcal: Num; protein_g: Num }[]) {
    const t = kcalByDay.get(r.day) ?? { kcal: 0, protein: 0 };
    t.kcal += Number(r.kcal); t.protein += Number(r.protein_g ?? 0);
    kcalByDay.set(r.day, t);
  }
  const loggedDays = [...kcalByDay.values()].filter((t) => t.kcal >= FULL_DAY_KCAL).length;
  const y = kcalByDay.get(yest) ?? { kcal: 0, protein: 0 };
  const drinkDay = (lastDrink?.[0] as { day: string } | undefined)?.day ?? null;
  const foodStart = (firstFood?.[0] as { day: string } | undefined)?.day ?? null;
  const dryFrom = drinkDay ? addDays(drinkDay, 1) : foodStart;
  const before = (lastBefore?.[0] as { session_date: string } | undefined)?.session_date ?? null;
  const scan = lastScan?.[0] as { scanned_on: string; weight_kg: Num | null; body_fat_pct: Num | null } | undefined;
  const wi = lastWeigh?.[0] as { measured_on: string; weight_kg: Num } | undefined;
  const nowKg = wi && (!scan?.weight_kg || wi.measured_on >= scan.scanned_on) ? Number(wi.weight_kg) : scan?.weight_kg != null ? Number(scan.weight_kg) : null;
  const pep = pepTalk({
    today, units,
    inProgressTitle: week.inProgress?.title ?? null,
    doneTodayTitle: doneToday ? doneToday[doneToday.length - 1].title : null,
    nextDayName: day?.name ?? null,
    workoutsThisWeek: weekCount,
    daysSinceWorkout: before ? daysBetween(before, today) : null,
    roughNight: !!lastNight && (Number(lastNight.hours) < 6 || ["groggy", "tired", "exhausted"].includes(lastNight.wake_feeling ?? "")),
    yesterday: { ...y, logged: y.kcal >= FULL_DAY_KCAL },
    targets: { kcal: profile.target_kcal ?? null, protein: profile.protein_g ?? null },
    dryDays: dryFrom && loggedDays >= 4 ? daysBetween(dryFrom, today) : null,
    bodyFat: { now: scan?.body_fat_pct == null ? null : Number(scan.body_fat_pct), goal: profile.goal_body_fat_pct == null ? null : Number(profile.goal_body_fat_pct) },
    weight: { now: nowKg, goal: profile.goal_weight_kg == null ? null : Number(profile.goal_weight_kg) },
    holiday: brk ? { target: brk.workouts_per_week, done: week.breakDone, lastDay: brk.end_date === today } : null,
    skippedToday: skip ? { reason: skip.reason, day: skip.day_name } : null,
  });

  const tProt = profile.protein_g ?? null;

  // Morning check-in: mood and supplements (sleep hours come from Garmin) in one place, plus the weigh-in on Mon and Thu.
  const weighDay = isWeighDay(today);
  const weighedToday = wi?.measured_on === today;
  const checkParts = [
    { done: !!mindToday, label: "mood" },
    { done: (stackCount ?? 0) === 0 || (tickCount ?? 0) >= (stackCount ?? 0), label: "supplements" },
    ...(weighDay ? [{ done: weighedToday, label: "weigh-in" }] : []),
  ];
  const checkLeft = checkParts.filter((c) => !c.done).map((c) => c.label);
  // One line from the Coach: the punch from today's read, else the first pep line. A read from another day is old news,
  // and once you've trained, one written before the workout is too.
  const readDay = latest ? new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date(latest.created_at as string)) : null;
  const readFits = readDay === today && (!doneToday || latest!.kind === "session");
  const punchSig = readFits ? (latest!.signals as { punch?: string | null } | null)?.punch : null;
  // A skip today speaks first: the latest read was written before it.
  const skippedNow = !!skip && !week.inProgress && !doneToday;
  const coachLine = skippedNow ? pep[0] : punchSig ?? pep[0];
  const firstName = (profile.display_name ?? "").trim().split(/\s+/)[0] || null;
  const cardTitle = week.inProgress ? week.inProgress.title : doneToday ? doneToday[doneToday.length - 1].title : day ? day.name : "Rest and recover";
  const cardSub = day && !week.inProgress && !doneToday ? `${day.exercises.length} lifts` : null;

  // Bars: green only once the target is hit, otherwise the bar's own colour.
  const burn = energy.tdee ? Math.round(energy.tdee) : null;
  const steps = stepToday?.steps == null ? null : Number(stepToday.steps);
  const pct = (v: number, max: number) => Math.max(0, Math.min(100, Math.round((v / max) * 100)));
  const bars: { href: string; label: string; value: string; pct: number; color: string }[] = [];
  if (tProt) bars.push({ href: "/food", label: "Protein", value: `${Math.round(foodProtein)} / ${tProt} g`, pct: pct(foodProtein, tProt), color: proteinHit(foodProtein, tProt) ? "var(--jade)" : "var(--rust)" });
  const kTarget = profile.target_kcal ?? burn;
  if (kTarget) {
    const left = Math.round(kTarget - foodKcal);
    bars.push({ href: "/food", label: "Calories", value: left >= 0 ? `${left.toLocaleString("en-US")} left` : `${Math.abs(left).toLocaleString("en-US")} over`, pct: pct(foodKcal, kTarget), color: left >= 0 ? "var(--navy-fill)" : "var(--crimson)" });
  }
  const sleepH = lastNight ? Number(lastNight.hours) : null;
  const sleepMin = Math.round((sleepH ?? 0) * 60);
  bars.push({ href: "/progress/habits?tab=sleep", label: "Sleep", value: sleepH == null ? "Not logged" : `${Math.floor(sleepMin / 60)}h ${String(sleepMin % 60).padStart(2, "0")}m / 7h`, pct: pct(sleepH ?? 0, 7), color: (sleepH ?? 0) >= SLEEP_GOAL_H ? "var(--jade)" : "#5a6f93" });
  bars.push({ href: "/steps", label: "Steps", value: `${(steps ?? 0).toLocaleString("en-US")} / 10k`, pct: pct(steps ?? 0, 10000), color: (steps ?? 0) >= STEP_GOAL ? "var(--jade)" : "#5a6f93" });

  const allCheck = checkLeft.filter((c) => c !== "weigh-in").length === 0;
  const sessionLabel = week.inProgress ? "In progress" : doneToday ? "Done today ✓" : skippedNow ? dayOffStatus(skip!.reason) : day ? `${brk ? `Workout ${week.breakDone + 1} of ${Math.max(brk.workouts_per_week, week.breakDone + 1)}` : `Workout ${weekCount + 1} this week`}${cardSub ? ` · ${cardSub}` : ""}` : "Rest day";
  const restDay = skippedNow || (!week.inProgress && !doneToday && !day);
  const checkinBtn = evening
    ? { done: eveDone, due: !eveDone, status: eveDone ? "Done" : "Evening", href: "/mind#evening" }
    : { done: allCheck, due: !allCheck, status: allCheck ? "Done" : `${checkLeft.filter((c) => c !== "weigh-in").length} left`, href: "/checkin" };
  const sessionBtn = week.inProgress ? (
    <Link prefetch={false} href={`/train/session/${week.inProgress.id}`} className="btn" style={{ height: 48, width: "auto", flexShrink: 0, padding: "0 18px", boxShadow: "none" }}>Resume</Link>
  ) : doneToday ? (
    <Link prefetch={false} href={`/train/session/${doneToday[doneToday.length - 1].id}`} className="btn" style={{ height: 48, width: "auto", flexShrink: 0, padding: "0 18px", boxShadow: "none" }}>Review</Link>
  ) : day ? (
    <PhoneStartForm action={startSession} style={{ flexShrink: 0 }}>
      <input type="hidden" name="day_id" value={day.id} />
      <input type="hidden" name="quick" value="1" />
      <button type="submit" className="btn" style={{ height: 48, width: "auto", padding: "0 20px", boxShadow: "none" }}>Start</button>
    </PhoneStartForm>
  ) : null;

  return (
    <main className="screen" style={{ gap: 24 }}>
      <PageHeader gear aboveGap={14} above={fmtDate(today)} title={firstName ? `Hello, ${firstName}` : "Hello"} />

      <StoicCard line={stoicFor(today)} />

      {score.now.hasData ? (
        <Link prefetch={false} href="/score" className="card" aria-label={`Weekly score ${score.now.total} out of 100. ${changeLine(score.change)}`}
          style={{ padding: "14px 16px", display: "flex", alignItems: "center", gap: 16, color: "var(--navy)" }}>
          <span className="disp" style={{ fontSize: 44, lineHeight: 1, color: score.now.total >= ON_TRACK ? "var(--jade)" : "var(--crimson)" }}>{score.now.total}</span>
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: "block", fontSize: 17, fontWeight: 600 }}>Last 7 days</span>
            <span style={{ display: "block", fontSize: 15, color: score.change == null ? "var(--muted)" : score.change >= 0 ? "var(--jade)" : "var(--crimson)" }}>{changeLine(score.change)}</span>
          </span>
          <IconChevron />
        </Link>
      ) : null}

      {restDay ? (
        // Rest day or a skipped day: one slim line with the Coach, no big navy card.
        <Link prefetch={false} href="/progress" className="coachcard" aria-label="Open the Coach on Progress">
          <span style={{ flex: 1, minWidth: 0 }}>
            <span className="lab" style={{ display: "block", color: "var(--rust)", fontWeight: 800, letterSpacing: ".06em" }}>{sessionLabel.toUpperCase()}</span>
            <span className="disp" style={{ display: "block", fontSize: 19, fontWeight: 800, lineHeight: 1.25, marginTop: 2 }}>{coachLine}</span>
          </span>
          <IconChevron className="chev" />
        </Link>
      ) : (
        <section className="feature workout" aria-label="Today's workout" style={{ gap: 12, padding: "14px 14px 16px 18px", borderRadius: 18 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span className="eyebrow" style={{ display: "block", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{sessionLabel}</span>
              <span className="disp" style={{ display: "block", fontSize: 24, fontWeight: 800, lineHeight: 1.15 }}>{cardTitle}</span>
            </span>
            {sessionBtn}
          </div>
          {/* The Coach's line lives in the workout card: it's almost always about this session. */}
          <Link prefetch={false} href="/progress" aria-label="Open the Coach on Progress"
            style={{ display: "flex", alignItems: "center", gap: 10, paddingTop: 12, borderTop: "1px solid rgba(255,255,255,.3)", color: "#fff", textDecoration: "none" }}>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: "block", fontSize: 14, fontWeight: 800, letterSpacing: ".06em", color: "#ffe9dd" }}>COACH</span>
              <span style={{ display: "block", fontSize: 17, fontWeight: 700, lineHeight: 1.35, marginTop: 2 }}>{coachLine}</span>
            </span>
            <IconChevron />
          </Link>
          {owedNote && !week.inProgress && !doneToday ? owedNote : null}
        </section>
      )}

      {habits.length ? <HabitsSection habits={habits} today={today} compact /> : null}

      <InstallCard />

      {brk ? (
        <section className="card cream" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 4 }}>
          <p className="lab" style={{ color: "var(--rust)", fontWeight: 700 }}>Holiday mode · {breakLabel(brk)}</p>
          <p className="cap">{brk.end_date === today ? "Last day" : `Back ${fmtDate(addDays(brk.end_date, 1))}`}</p>
        </section>
      ) : null}

      {checkinBtn.due ? <TodayLog checkin={checkinBtn} /> : null}

      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {bars.map((b) => (
          <Link key={b.label} prefetch={false} href={b.href as never} className="tbar" aria-label={`${b.label}: ${b.value}`}>
            <i style={{ width: `${b.pct}%`, background: b.color }} />
            {/* Navy text underneath, the same text in white on top clipped to the fill: crisp wherever the fill ends. */}
            <span><span>{b.label}</span><span>{b.value}</span></span>
            <span aria-hidden style={{ color: "#fff", clipPath: `inset(0 ${100 - b.pct}% 0 0)` }}><span>{b.label}</span><span>{b.value}</span></span>
          </Link>
        ))}
      </div>
      <AskBox />
    </main>
  );
}
