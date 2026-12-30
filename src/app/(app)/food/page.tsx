import { isAssisted } from "@/lib/load";
import Link from "next/link";
import { PageHeader } from "@/components/ui";
import { IconBack, IconChevron, IconCoach, IconPen, IconPlus } from "@/components/icons";
import { getContext } from "@/lib/data";
import { addDays, fmtLong, fmtDate } from "@/lib/dates";
import { getEnergy, dayTotals, FOOD_DAYS_BACK, KCAL_PER_KG, type Energy, type DayTotal } from "@/lib/energy";
import { w, unit, type Units } from "@/lib/units";
import { applySuggestedTarget } from "./actions";
import { DayNav } from "./day-nav";
import { EditFoods } from "./edit-foods";
import { macroLine } from "@/lib/portion";
import type { FoodRow } from "@/lib/rows";
import { todayLine, liftTrend, muscleCheck, proteinHitAt, type DayFull } from "@/lib/food-coach";
import { trendPoints, trendRate } from "@/lib/coach";
import { analyzePlate, type PlateRow } from "@/lib/plate";
import { fetchAll } from "@/lib/fetch-all";
import { macroDays, type MacroRow, type Step } from "@/lib/food-trends";
import { activeBreak, getBreaks, isHolidayWorkout } from "@/lib/breaks";
import { MacroTrends } from "./macro-trends";
import { PlateCard } from "./plate-card";
import { MealIdea } from "./meal-idea";
import { CaloriesCard } from "./calories-card";
import { PhoneWhenOffline } from "./phone-when-offline";
import { HeldPhotos } from "./held-photos";
import { BurnCard } from "./burn-card";
import { getBurnCheck } from "@/lib/burn-check";

export default async function FoodPage({ searchParams }: { searchParams: Promise<{ day?: string; edit?: string; view?: string; range?: string; item?: string }> }) {
  const { supabase, today, profile, units, tz } = await getContext();
  const sp = await searchParams;
  const day = sp.day && /^\d{4}-\d{2}-\d{2}$/.test(sp.day) && sp.day <= today && sp.day >= addDays(today, -FOOD_DAYS_BACK) ? sp.day : today;
  const view = sp.view === "week" ? "week" : "day";
  const range: Range = (RANGES as readonly string[]).includes(sp.range ?? "") ? (sp.range as Range) : "week";
  const rangeStart = startOfRange(range, today);
  const checkFrom = addDays(today, -7);
  const burnP = view === "week" && sp.edit !== "1" && profile.burn_kcal ? getBurnCheck(supabase, today) : null;
  // Independent of the batch below, so it starts at the same time (one round trip, not two).
  const checkP = Promise.all([
    supabase.from("food_logs").select("day, kcal, protein_g").gte("day", checkFrom).lt("day", today),
    trendPoints(supabase, today),
    supabase.from("sessions").select("id").eq("status", "done").eq("session_date", today).limit(1),
    supabase.from("session_exercises").select("exercise_id, exercises(name), sessions!inner(session_date, status, kind), session_sets(weight_kg, done)")
      .eq("sessions.status", "done").gte("sessions.session_date", addDays(today, -42)),
    supabase.from("food_logs").select("id, day, name, kcal, protein_g, carbs_g, fat_g, source").gte("day", addDays(today, -13)).lte("day", today),
    getBreaks(supabase),
  ]);
  const [{ data: rows }, energy, week, { data: lastWeigh }, { data: lastScan }] = await Promise.all([
    supabase.from("food_logs").select("id, name, kcal, protein_g, carbs_g, fat_g, portion, source, saved_food_id, saved_foods(kcal, protein_g, carbs_g, fat_g, base_g)").eq("day", day).order("created_at"),
    getEnergy(supabase, today, profile.sex, profile.target_rate_kg_week == null ? null : Number(profile.target_rate_kg_week), profile.burn_kcal ?? null),
    // Paged: a few months of food is more rows than one request returns. A failed load leaves the rest of the page working.
    fetchAll<MacroRow>((a, b) => supabase.from("food_logs").select("day, kcal, protein_g, carbs_g, fat_g").gte("day", rangeStart < checkFrom ? rangeStart : checkFrom).lte("day", today).order("id").range(a, b)).catch((): MacroRow[] => []),
    supabase.from("weigh_ins").select("measured_on, weight_kg").order("measured_on", { ascending: false }).limit(1),
    supabase.from("scans").select("scanned_on, weight_kg").not("weight_kg", "is", null).order("scanned_on", { ascending: false }).limit(1),
  ]);
  const [{ data: last7 }, points, { data: doneToday }, { data: liftRows }, { data: plateRows }, breaks] = await checkP;
  const onBreak = activeBreak(breaks, today) != null;
  const items = (rows ?? []) as unknown as { id: string; name: string; kcal: number; protein_g: number; carbs_g: number | null; fat_g: number | null; portion: string | null; source: string; saved_foods: { kcal: number; protein_g: number; carbs_g: number | null; fat_g: number | null; base_g: number | null } | null }[];
  const kcal = items.reduce((s, r) => s + Number(r.kcal), 0);
  const protein = items.reduce((s, r) => s + Number(r.protein_g), 0);
  const carbs = items.reduce((s, r) => s + Number(r.carbs_g ?? 0), 0);
  const fat = items.reduce((s, r) => s + Number(r.fat_g ?? 0), 0);
  const tK = profile.target_kcal ?? null, tP = profile.protein_g ?? null;
  const totals = new Map(dayTotals(week as FoodRow[]).map((d) => [d.day, d]));

  // Latest known body weight: newest of the last weigh-in and the last scan.
  const wi = lastWeigh?.[0] as { measured_on: string; weight_kg: number } | undefined;
  const sc = lastScan?.[0] as { scanned_on: string; weight_kg: number } | undefined;
  const currentKg = wi && (!sc || wi.measured_on >= sc.scanned_on) ? Number(wi.weight_kg) : sc ? Number(sc.weight_kg) : null;

  // Coach: one line for today, plus the weekly muscle check.
  const hour = Number(new Intl.DateTimeFormat("en-US", { hour: "numeric", hourCycle: "h23", timeZone: tz }).format(new Date()));
  const coachLine = day === today ? todayLine({ hour, trained: (doneToday ?? []).length > 0, kcal, targetKcal: tK, protein, targetProtein: tP }) : null;
  const liftMap = new Map<string, { top: number | null; date: string }[]>();
  for (const r of (liftRows ?? []) as unknown as { exercise_id: string; sessions: { session_date: string; kind: string }; session_sets: { weight_kg: number | null; done: boolean }[] | null }[]) {
    if (isHolidayWorkout(r.sessions.kind, r.sessions.session_date, breaks)) continue;
    if (isAssisted((r as unknown as { exercises?: { name: string } | null }).exercises?.name ?? "")) continue;
    const ws = (r.session_sets ?? []).filter((x) => x.done).map((x) => Number(x.weight_kg)).filter((x) => x > 0);
    if (!liftMap.has(r.exercise_id)) liftMap.set(r.exercise_id, []);
    liftMap.get(r.exercise_id)!.push({ date: r.sessions.session_date, top: ws.length ? Math.max(...ws) : null });
  }
  const check = muscleCheck({
    fullDays: dayTotals((last7 ?? []) as FoodRow[]).filter((d) => d.kcal >= FULL_DAY_KCAL).map((d): DayFull => ({ day: d.day, kcal: d.kcal, protein: d.protein })),
    rateKgWeek: trendRate(points, today), currentKg,
    // Away with a kettlebell, your lifts can't say anything about muscle: weight, calories and protein still can.
    lifts: onBreak ? null : liftTrend([...liftMap.values()], checkFrom),
    burn: energy.tdee ? Math.round(energy.tdee) : null, targetKcal: tK, targetProtein: tP,
  });

  const plate = analyzePlate((plateRows ?? []) as PlateRow[], { today, targetKcal: tK, targetProtein: tP });

  const yesterday = addDays(today, -1);
  const edit = sp.edit === "1";
  const focusId = edit && sp.item ? sp.item : null;
  const min = addDays(today, -FOOD_DAYS_BACK);
  const q = (extra: Record<string, string>) => {
    const u = new URLSearchParams({ ...(day !== today ? { day } : {}), ...extra }).toString();
    return `/food${u ? `?${u}` : ""}`;
  };
  const viewHref = q(view === "week" ? { view: "week" } : {});
  const showSuggest = (energy.source === "measured" || energy.source === "watch") && energy.suggestedTarget != null && tK != null && Math.abs(energy.suggestedTarget - tK) >= 100;

  // Burn (watch number when set) drives the weekly deficit strip only.
  const burn = energy.tdee ? Math.round(energy.tdee) : null;
  const wkStart = sundayOf(today);
  const LETTERS = ["S", "M", "T", "W", "T", "F", "S"], NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const wkDays = LETTERS.map((letter, i) => {
    const d = addDays(wkStart, i);
    const eaten = totals.get(d)?.kcal ?? 0;
    const full = eaten >= FULL_DAY_KCAL;
    const diff = burn != null && full ? Math.round(burn - eaten) : null;
    return { d, letter, name: NAMES[i], eaten, full, diff };
  });
  const counted = wkDays.filter((x) => x.diff != null);
  const weekUnder = counted.length ? counted.reduce((t, x) => t + (x.diff as number), 0) : null;
  const weekLine = weekUnder == null ? "Log full days to see your week"
    : `${Math.abs(weekUnder).toLocaleString("en-US")} kcal ${weekUnder >= 0 ? "under" : "over"} your burn this week${Math.abs(weekUnder) / KCAL_PER_KG >= 0.05 ? ` (~${(Math.abs(weekUnder) / KCAL_PER_KG).toFixed(1)} kg)` : ""}`;
  const dayTitle = day === today ? `Today, ${fmtDate(day)}` : day === yesterday ? `Yesterday, ${fmtDate(day)}` : fmtLong(day);
  const loggedKcal = Math.round(kcal).toLocaleString("en-US");

  const foodLog = (
        <details className="card" style={dropCard}>
          <summary style={dropSummary}>
            <span>
              <span style={{ display: "block", fontSize: 17, fontWeight: 700 }}>Food log</span>
              <span style={dropSub}>{items.length ? `${items.length} ${items.length === 1 ? "entry" : "entries"} · ${loggedKcal} kcal` : `Nothing logged ${day === today ? "yet today" : "this day"}`}</span>
            </span>
            <Chevron />
          </summary>
          {items.length ? (
            <div className="list" style={{ borderTop: "1px solid var(--line-soft)", padding: "0 20px" }}>
              {items.map((r) => (
                <Link key={r.id} prefetch={false} href={q({ edit: "1", item: r.id })} className="li" aria-label={`Edit ${r.name}`} style={{ textDecoration: "none", color: "inherit" }}>
                  <div style={{ flexGrow: 1, minWidth: 0 }}>
                    <p className="t" style={{ fontSize: 17, lineHeight: 1.3 }}>{r.name}</p>
                    <p className="s">{r.portion ? `${r.portion} · ` : ""}{macroLine(r)}</p>
                  </div>
                  <p className="v">{Number(r.kcal).toLocaleString("en-US")} kcal</p>
                  <IconChevron size={18} />
                </Link>
              ))}
            </div>
          ) : (
            <p style={{ padding: "0 20px 20px", fontSize: 17, color: "var(--muted)", lineHeight: 1.5 }}>Add what you eat as you go. Saved shakes and repeat meals are one tap.</p>
          )}
        </details>
  );
  const garmin = await burnP;
  const burnDetails = garmin?.synced && energy.source === "watch" && energy.tdee ? (
        <BurnCard tdee={energy.tdee} check={garmin.check} units={units} suggest={showSuggest ? (
              <form action={applySuggestedTarget} style={{ display: "flex", alignItems: "center", gap: 10, justifyContent: "space-between" }}>
                <input type="hidden" name="kcal" value={energy.suggestedTarget!} />
                <input type="hidden" name="tdee" value={energy.tdee} />
                <span style={{ fontSize: 17, fontWeight: 600 }}>To hit your rate, eat {energy.suggestedTarget!.toLocaleString("en-US")} a day.</span>
                <button type="submit" className="btn2">Use it</button>
              </form>
            ) : null} />
  ) : (
        <details className="card" style={dropCard}>
          <summary style={dropSummary}>
            <span>
              <span style={{ display: "block", fontSize: 17, fontWeight: 700 }}>How your burn is worked out</span>
              <span style={dropSub}>{energy.source === "watch" ? "From your watch, set in Settings" : energy.source === "measured" ? "From your food log and weigh-ins" : `${Math.min(energy.loggedDays, energy.daysNeeded)} of ${energy.daysNeeded} full days logged`}</span>
            </span>
            <Chevron />
          </summary>
          <div style={{ padding: "0 20px 20px", display: "grid", gap: 14 }}>
            {energy.source !== "measured" && energy.source !== "watch" ? (
              <div className="meter" role="progressbar" aria-valuenow={energy.loggedDays} aria-valuemax={energy.daysNeeded} aria-label="Full days logged">
                <i style={{ width: `${Math.min(100, (energy.loggedDays / energy.daysNeeded) * 100)}%`, background: "var(--kingfisher)" }} />
              </div>
            ) : null}
            <p style={{ fontSize: 17, color: "var(--muted)", lineHeight: 1.5 }}>
              {energy.source === "watch"
                ? "This is the daily burn from your Garmin, which you entered in Settings > Profile & goals. Change it there if your watch average moves."
                : energy.source === "measured"
                ? `Worked out from ${energy.loggedDays} full days averaging ${energy.avgKcal?.toLocaleString("en-US")} kcal, while your weight moved ${energy.rateKgWeek! > 0 ? "+" : ""}${energy.rateKgWeek!.toFixed(2)} kg a week. It keeps updating as you log.`
                : `For now it's a formula estimate from your latest scan. Log full days and weigh in Monday and Thursday: once ${energy.daysNeeded} full days are in, it's recalculated from what you actually eat and how your weight moves.`}
            </p>
            {showSuggest ? (
              <form action={applySuggestedTarget} style={{ display: "flex", alignItems: "center", gap: 10, justifyContent: "space-between" }}>
                <input type="hidden" name="kcal" value={energy.suggestedTarget!} />
                <input type="hidden" name="tdee" value={energy.tdee!} />
                <span style={{ fontSize: 17, fontWeight: 600 }}>To hit your rate, eat {energy.suggestedTarget!.toLocaleString("en-US")} a day.</span>
                <button type="submit" className="btn2">Use it</button>
              </form>
            ) : null}
          </div>
        </details>
  );

  return (
    <main className="screen" style={{ gap: 20 }}>
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <PageHeader
          title={view === "week" && !edit ? "Food trends" : "Food"}
          above={edit ? <span style={{ color: "var(--rust)", fontWeight: 700 }}>Editing</span> : undefined}
        />
        {view === "week" && !edit ? null : <DayNav day={day} today={today} min={min} edit={edit} label={dayTitle} />}
      </div>

      <PhoneWhenOffline to={day === today ? "/food/live" : `/food/live?day=${day}`} />
      {edit ? null : <HeldPhotos day={day} />}

      {edit ? (
        <>
          <div style={{ background: "var(--tint-ember)", border: "1.5px solid var(--rust)", borderRadius: 14, padding: "12px 14px", display: "flex", gap: 10, alignItems: "center", color: "var(--rust)" }}>
            <IconPen size={18} />
            <p style={{ fontSize: 15, fontWeight: 600, margin: 0 }}>Change the name, numbers or day, or remove it.</p>
          </div>
          <EditFoods key={day + (focusId ?? "")} items={focusId ? items.filter((r) => r.id === focusId) : items} day={day} today={today} min={min} exitHref={viewHref} />
        </>
      ) : (
      <>
      {view === "week" ? (
        <>
          <Link prefetch={false} href={q({})} className="pill" style={{ alignSelf: "flex-start" }}><IconBack size={18} />Back to today</Link>
          <RangePills range={range} />
          <MacroTrends days={macroDays(week).filter((d) => d.kcal >= FULL_DAY_KCAL)} from={range === "week" ? checkFrom : rangeStart} to={yesterday} step={STEP[range]}
            targets={{ kcal: tK, fat: profile.fat_g ?? null, carbs: profile.carbs_g ?? null, protein: tP }} />
          <section className="feature" aria-label="Deficit" style={{ padding: 20, gap: 20, borderRadius: 20 }}>
            <WeekView today={today} range={range} totals={totals} energy={energy} proteinTarget={tP} currentKg={currentKg} goalKg={profile.goal_weight_kg == null ? null : Number(profile.goal_weight_kg)} units={units} />
          </section>
          {check ? <MuscleCard onBreak={onBreak} c={check} units={units} /> : null}
          {burnDetails}
        </>
      ) : (
      <>
      <Link prefetch={false} href={`/food/add${day === today ? "" : `?day=${day}`}`} className="btn"
        style={{ height: 60, borderRadius: 16, fontSize: 18, boxShadow: "0 6px 16px rgba(180,72,36,.28)" }}>
        <IconPlus size={22} />Add food
      </Link>

      <CaloriesCard kcal={kcal} protein={protein} carbs={carbs} fat={fat} targets={{ kcal: tK, protein: tP, carbs: profile.carbs_g ?? null, fat: profile.fat_g ?? null }} coachLine={coachLine} />

      <Link prefetch={false} href={q({ view: "week" })} className="card" aria-label="Food trends"
        style={{ display: "flex", alignItems: "center", gap: 12, padding: "14px 16px", color: "var(--navy)", textDecoration: "none",
          boxShadow: check ? `inset 5px 0 0 ${check.ok ? "var(--jade)" : "var(--crimson)"}` : undefined }}>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: "block", fontSize: 17, fontWeight: 700 }}>Food trends</span>
          <span style={{ display: "block", fontSize: 16, fontWeight: 600, lineHeight: 1.35, marginTop: 2, color: check ? (check.ok ? "var(--jade)" : "var(--crimson)") : "var(--muted)" }}>
            {check ? check.title : weekLine}
          </span>
        </span>
        <IconChevron className="chev" />
      </Link>

      {day === today ? <MealIdea /> : null}

      {foodLog}

      {day === today ? <PlateCard plate={plate} /> : null}
      </>
      )}
      </>
      )}
    </main>
  );
}

const dropCard = { padding: 0, overflow: "hidden", borderRadius: 16 } as const;
const dropSummary = { listStyle: "none", cursor: "pointer", minHeight: 64, padding: "12px 20px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, color: "var(--navy)" } as const;
const dropSub = { display: "block", fontSize: 15, color: "var(--muted)", marginTop: 4 } as const;

function Chevron() {
  return (
    <svg className="chev" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden style={{ flexShrink: 0 }}>
      <path d="M6 9l6 6 6-6" />
    </svg>
  );
}

/** Sunday that starts the week containing `iso` (week strips are Sunday-first). */
const RANGES = ["week", "1m", "3m", "6m", "ytd", "1y"] as const;
type Range = (typeof RANGES)[number];
const RANGE_LABEL: Record<Range, string> = { week: "1W", "1m": "1M", "3m": "3M", "6m": "6M", ytd: "YTD", "1y": "1Y" };
/** One bar per day for a week or a month, per week for 3 months, per month beyond that. */
const STEP: Record<Range, Step> = { week: "day", "1m": "day", "3m": "week", "6m": "month", ytd: "month", "1y": "month" };

const daysBetweenIso = (a: string, b: string) => Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / 86400000);
const monthStart = (iso: string, back: number) => { const d = new Date(iso.slice(0, 7) + "-01T12:00:00Z"); d.setUTCMonth(d.getUTCMonth() - back); return d.toISOString().slice(0, 10); };

/** First day shown: this Sunday for a week, whole Sunday-start weeks for 1 and 3 months, whole months for the rest. */
function startOfRange(r: Range, today: string): string {
  if (r === "week") return sundayOf(today);
  if (r === "1m") return addDays(sundayOf(today), -7 * 4);
  if (r === "3m") return addDays(sundayOf(today), -7 * 12);
  if (r === "6m") return monthStart(today, 5);
  if (r === "ytd") return today.slice(0, 4) + "-01-01";
  return monthStart(today, 11);
}

function sundayOf(iso: string): string {
  return addDays(iso, -new Date(iso + "T12:00:00Z").getUTCDay());
}

/** A logged day under this is treated as unfinished: shown, but left out of the weekly maths (same bar as the TDEE maths). */
const FULL_DAY_KCAL = 1000;
const C_DEFICIT = "#4fc59f", C_OVER = "#e0605a", C_PROTEIN = "#d0612f";

/** The terracotta TDEE block, the same on both tabs: label row, then one big number with its unit beside it. */
function TdeeBlock({ energy, sub }: { energy: Energy; sub: string | null }) {
  return (
    <div style={{ background: "var(--rust)", borderRadius: 16, padding: "16px 18px", display: "flex", flexDirection: "column", gap: 8 }}>
      <span style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
        <span style={{ fontSize: 15, fontWeight: 700, letterSpacing: ".06em", textTransform: "uppercase", whiteSpace: "nowrap" }}>You burn</span>
        <span style={{ background: "rgba(255,255,255,.22)", fontSize: 15, fontWeight: 600, padding: "2px 10px", borderRadius: 999 }}>{energy.source === "watch" ? "From your watch" : energy.source === "measured" ? "Measured" : "Estimate"}</span>
      </span>
      {energy.tdee ? (
        <span style={{ display: "flex", alignItems: "baseline", gap: 8, flexWrap: "wrap" }}>
          <span className="num" style={{ fontSize: 34, fontWeight: 800, lineHeight: 1, letterSpacing: "-0.02em" }}>{energy.tdee.toLocaleString("en-US")}</span>
          <span style={{ fontSize: 16, fontWeight: 600 }}>kcal burned a day</span>
        </span>
      ) : <span style={{ fontSize: 16, fontWeight: 600 }}>Add your watch burn in Settings</span>}
      {energy.tdee && sub ? <span style={{ fontSize: 15, fontWeight: 600, color: "rgba(255,255,255,.85)" }}>{sub}</span> : null}
    </div>
  );
}


/** One set of ranges for the whole Food trends page. */
function RangePills({ range }: { range: Range }) {
  return (
    <div role="group" aria-label="Time range" style={{ display: "grid", gridTemplateColumns: `repeat(${RANGES.length}, minmax(0,1fr))`, gap: 6 }}>
      {RANGES.map((r) => (
        <Link key={r} prefetch={false} replace scroll={false} href={`/food?view=week${r === "week" ? "" : `&range=${r}`}`} aria-current={range === r ? "true" : undefined}
          className="pill" style={{ padding: 0, minWidth: 0, ...(range === r ? { background: "var(--rust)", borderColor: "var(--rust)", color: "#fff", fontWeight: 800 } : {}) }}>
          {RANGE_LABEL[r]}
        </Link>
      ))}
    </div>
  );
}

/** Deficit vs TDEE over the range (1W is this week, Sun to Sat), then weight, protein and goal rows. */
function WeekView({ today, range, totals, energy, proteinTarget, currentKg, goalKg, units }: {
  today: string; range: Range; totals: Map<string, DayTotal>; energy: Energy; proteinTarget: number | null; currentKg: number | null; goalKg: number | null; units: Units;
}) {
  const tdee = energy.tdee;
  const start = startOfRange(range, today);
  const nDays = daysBetweenIso(start, today) + 1 + (range === "week" ? 6 - daysBetweenIso(start, today) : 0);
  const days = Array.from({ length: nDays }, (_, i) => {
    const d = addDays(start, i);
    const t = totals.get(d);
    const kcal = t?.kcal ?? 0;
    return { d, kcal, protein: t?.protein ?? 0, full: d < today && kcal >= FULL_DAY_KCAL };
  });
  const fullDays = days.filter((x) => x.full);
  const counted = tdee ? fullDays : [];
  const total = tdee ? Math.round(counted.reduce((s, x) => s + (tdee - x.kcal), 0)) : 0;
  const has = counted.length > 0;
  const under = total >= 0;
  const kg = Math.abs(total) / KCAL_PER_KG;
  const rate = energy.rateKgWeek;
  const hits = proteinTarget ? fullDays.map((x) => x.protein >= proteinHitAt(proteinTarget)) : [];

  // Goal projection: only once the TDEE is measured (enough logs and weigh-ins), never a guessed date.
  let goalTitle = "Goal weight";
  let goalSub: string | null = null;
  let goalVal: string | null = null;
  let goalLink = false;
  if (goalKg == null) {
    goalSub = "Set one to see when you'll get there";
    goalLink = true;
  } else {
    goalTitle = `Goal ${w(goalKg, units)} ${unit(units)}`;
    const toGo = currentKg == null ? null : currentKg - goalKg;
    if (toGo != null && Math.abs(toGo) < 0.3) { goalSub = "You're there"; goalVal = "Reached"; }
    else if (energy.source !== "measured" || rate == null || currentKg == null) goalSub = "Projection starts once your TDEE is measured";
    else if (toGo! > 0 === rate < 0 && Math.abs(rate) >= 0.05) {
      const weeks = Math.abs(toGo!) / Math.abs(rate);
      const by = weeks > 104 ? "more than 2 years" : fmtDate(addDays(today, Math.round(weeks * 7)));
      goalSub = `${w(Math.abs(toGo!), units)} ${unit(units)} to go. At this pace: ${by}`;
    } else goalSub = "Not moving toward it yet";
  }

  return (
    <>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
        <div>
          <p className="num" style={{ fontSize: 44, fontWeight: 800, letterSpacing: "-0.03em", lineHeight: 1 }}>
            {has ? Math.abs(total).toLocaleString("en-US") : "–"}<span style={{ fontSize: 20, fontWeight: 700 }}> kcal</span>
          </p>
          <p style={{ fontSize: 17, color: "var(--on-navy-muted)", marginTop: 8, lineHeight: 1.4 }}>
            {!tdee ? "Log a Tanita scan so your TDEE can be worked out."
              : !has ? (range === "week" ? "No full days yet this week. Today counts once it's over." : "No full days logged in this period yet.")
              : `${under ? "under" : "over"} your TDEE${kg >= 0.05 ? `, about ${kg.toFixed(1)} kg of fat` : ""}${range === "week" ? " this week" : ` over ${counted.length} full day${counted.length === 1 ? "" : "s"}`}`}
          </p>
        </div>
        {has ? (
          <span style={{ background: under ? "var(--pill-good-bg)" : "var(--pill-bad-bg)", color: under ? "var(--pill-good-fg)" : "var(--pill-bad-fg)", fontSize: 15, fontWeight: 700, padding: "6px 12px", borderRadius: 999, whiteSpace: "nowrap" }}>
            {under ? "In deficit" : "Over TDEE"}
          </span>
        ) : null}
      </div>

      <TdeeBlock energy={energy} sub={null} />

      <div style={{ display: "flex", flexDirection: "column", marginBottom: -14 }}>
        <Row title="Weight trend" value={rate == null ? "–" : `${rate > 0 ? "+" : rate < 0 ? "−" : ""}${w(Math.abs(rate), units)} ${unit(units)}/wk`}
          sub={rate == null ? "A few more weigh-ins and the trend shows" : null}
          color={rate != null && rate < 0 ? C_DEFICIT : rate != null && rate > 0 ? C_OVER : "#fff"} />
        {proteinTarget ? (
          <div style={rowStyle}>
            <span>
              <span style={{ display: "block", fontSize: 17, fontWeight: 600 }}>Protein</span>
              <span style={rowSub}>Full days at {Math.round(proteinHitAt(proteinTarget))} g or more</span>
            </span>
            <span style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 8 }}>
              <span className="num" style={{ fontSize: 22, fontWeight: 800, color: C_PROTEIN, whiteSpace: "nowrap" }}>{hits.length ? `${hits.filter(Boolean).length} of ${hits.length}` : "–"}</span>
              {hits.length && range === "week" ? (
                <span style={{ display: "flex", gap: 6 }} aria-hidden>
                  {hits.map((h, i) => <i key={i} style={{ width: 12, height: 12, borderRadius: 999, boxSizing: "border-box", display: "inline-block", background: h ? C_PROTEIN : "transparent", border: h ? undefined : `2px solid ${C_PROTEIN}` }} />)}
                </span>
              ) : null}
            </span>
          </div>
        ) : null}
        {goalLink ? (
          <Link prefetch={false} href="/settings/profile" style={{ ...rowStyle, textDecoration: "none", color: "#fff" }}>
            <span>
              <span style={{ display: "block", fontSize: 17, fontWeight: 600 }}>{goalTitle}</span>
              <span style={rowSub}>{goalSub}</span>
            </span>
            <span className="btn2" style={{ background: "var(--navy-2)", color: "#fff", borderColor: "transparent", fontSize: 17 }}>Set goal</span>
          </Link>
        ) : (
          <Row title={goalTitle} sub={goalSub} value={goalVal} color="#fff" />
        )}
      </div>
    </>
  );
}

const rowStyle = { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, padding: "14px 0", borderTop: "1px solid var(--navy-2)" } as const;
const rowSub = { display: "block", fontSize: 15, color: "var(--on-navy-muted)", marginTop: 4, lineHeight: 1.35 } as const;

function Row({ title, sub, value, color }: { title: string; sub: string | null; value: string | null; color: string }) {
  return (
    <div style={rowStyle}>
      <span>
        <span style={{ display: "block", fontSize: 17, fontWeight: 600 }}>{title}</span>
        {sub ? <span style={rowSub}>{sub}</span> : null}
      </span>
      {value ? <span className="num" style={{ fontSize: 22, fontWeight: 800, color, whiteSpace: "nowrap" }}>{value}</span> : null}
    </div>
  );
}

const fmtRate = (r: number, units: Units) => `${r > 0 ? "+" : r < 0 ? "−" : ""}${w(Math.abs(r), units)} ${unit(units)}/wk`;
const LIFT_LABEL = { up: "Going up", holding: "Holding", slipping: "Slipping" } as const;

/** Weekly muscle check: green when the week protects muscle, red with one instruction when it doesn't. */
function MuscleCard({ c, units, onBreak }: { c: NonNullable<ReturnType<typeof muscleCheck>>; units: Units; onBreak: boolean }) {
  const color = c.ok ? "var(--jade)" : "var(--crimson)";
  const stats = [
    { label: "Avg, last 7 days", value: c.avgKcal != null ? `${c.avgKcal.toLocaleString("en-US")} kcal` : "–" },
    { label: "Weight", value: c.rateKgWeek != null ? fmtRate(c.rateKgWeek, units) : "–" },
    { label: "Lifts", value: c.lifts ? LIFT_LABEL[c.lifts] : onBreak ? "On holiday" : "–" },
    { label: "Protein days", value: `${c.proteinHit} of ${c.proteinDays}` },
  ];
  return (
    <section className="card" aria-label="Muscle check" style={{ padding: 18, borderRadius: 20, border: `2px solid ${color}`, display: "flex", flexDirection: "column", gap: 14 }}>
      <p style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 18, fontWeight: 800, color: "var(--navy)", margin: 0 }}>
        <span style={{ color }}><IconCoach size={24} /></span>{c.title}
      </p>
      {c.advice ? <p style={{ fontSize: 16, fontWeight: 600, lineHeight: 1.45, color: "var(--crimson)", margin: 0 }}>{c.advice}</p> : null}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px 16px" }}>
        {stats.map((x) => (
          <div key={x.label}>
            <p style={{ fontSize: 15, color: "var(--muted)", margin: 0 }}>{x.label}</p>
            <p className="num" style={{ fontSize: 20, fontWeight: 800, color: "var(--navy)", margin: 0 }}>{x.value}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
