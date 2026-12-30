/* eslint-disable @typescript-eslint/no-explicit-any -- Deno edge function: Supabase rows are untyped here. */
// Weekly summary email: Sunday 19:00 (Europe/Madrid), covering Monday to Sunday.
// Called hourly on Sundays by pg_cron; only sends inside the 19:00-20:59 local window,
// and at most once per user per week (reminder_log kind 'weekly_email').
// POST ?test=1 (with the cron secret) sends this week's email right away, marked [Test].
// Charts are PNG images rendered by quickchart.io, because email clients strip live charts.
import { createClient } from "npm:@supabase/supabase-js@2";
import { analyzePlate, type PlateRow } from "./plate.ts";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const TZ = "Europe/Madrid";
const FROM = "Coltasi Fit <coach@coltasi.com>";
const APP = "https://www.coltasi.com";
const SLEEP_GOAL = 7;

const C = {
  navy: "#153261", king: "#298EB6", lagoon: "#2AB3D1", ember: "#D96B29", rust: "#B0401D",
  cream: "#F2EBD7", slate: "#42494D", stone: "#7F8383", mist: "#ABAA9F", tint: "#E8F4F9",
};

// ---------- dates ----------
function localParts(d = new Date()) {
  const f = new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", weekday: "short", hourCycle: "h23",
  });
  const p = Object.fromEntries(f.formatToParts(d).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour), dow: p.weekday };
}
function addDays(iso: string, n: number) {
  const d = new Date(iso + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
function mondayOf(iso: string) {
  const dow = (new Date(iso + "T12:00:00Z").getUTCDay() + 6) % 7;
  return addDays(iso, -dow);
}
const DAY = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const LONG_DAY = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
/** "January 7th, 2027", the same as the app (src/lib/dates.ts). */
function writtenDate(iso: string) {
  const d = Number(iso.slice(8, 10));
  const month = new Date(iso + "T12:00:00Z").toLocaleDateString("en-US", { month: "long", timeZone: "UTC" });
  return `${month} ${d}${d >= 11 && d <= 13 ? "th" : (["th", "st", "nd", "rd"][d % 10] ?? "th")}, ${iso.slice(0, 4)}`;
}
const r1 = (n: number) => Math.round(n * 10) / 10;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

// ---------- data ----------
type Top = { kind: "kg" | "reps"; value: number; label: string };
// Mirror of src/lib/load.ts: on these the kg is machine help, so less is harder.
const isAssisted = (name: string) => /negative pull|assisted (pull|dip)/i.test(name);

function topOf(sets: any[], assisted = false): Top | null {
  const done = sets.filter((s) => s.done);
  if (!done.length) return null;
  if (assisted) {
    const help = done.filter((s) => s.weight_kg != null).map((s) => Number(s.weight_kg));
    if (help.length) return { kind: "kg", value: -Math.min(...help), label: `${r1(Math.min(...help))} kg help` };
  }
  const maxKg = Math.max(...done.map((s) => Number(s.weight_kg ?? 0)));
  if (maxKg > 0) return { kind: "kg", value: maxKg, label: `${r1(maxKg)} kg` };
  const maxReps = Math.max(...done.map((s) => Number(s.reps ?? 0)));
  return { kind: "reps", value: maxReps, label: `${maxReps} reps` };
}

async function buildFor(userId: string, monday: string) {
  const sunday = addDays(monday, 6);
  const histStart = addDays(monday, -90);
  const fourWkStart = addDays(monday, -21);

  const [sessQ, sleepQ, stepQ, weighQ, scanQ, coachQ, mindQ, eveQ, foodQ, profQ, plateQ, breakQ] = await Promise.all([
    admin.from("sessions").select("id, kind, title, session_date, status")
      .eq("user_id", userId).gte("session_date", histStart).lte("session_date", sunday).order("session_date"),
    admin.from("sleep_logs").select("night_of, hours, wake_feeling")
      .eq("user_id", userId).gte("night_of", addDays(fourWkStart, -1)).lte("night_of", sunday),
    admin.from("step_logs").select("day, steps").eq("user_id", userId).gte("day", addDays(monday, -7)).lte("day", sunday),
    admin.from("weigh_ins").select("measured_on, weight_kg").eq("user_id", userId).order("measured_on", { ascending: false }).limit(6),
    admin.from("scans").select("scanned_on, weight_kg").eq("user_id", userId).not("weight_kg", "is", null).order("scanned_on", { ascending: false }).limit(3),
    admin.from("coach_reads").select("next_session, created_at").eq("user_id", userId).order("created_at", { ascending: false }).limit(1),
    // Mind: scores only. Medication, side effects and notes never go in the email.
    admin.from("mind_checkins").select("day, mood, energy, anxiety").eq("user_id", userId).gte("day", addDays(monday, -7)).lte("day", sunday),
    admin.from("mind_evenings").select("day, enjoyed, connected, spoke_up, stress").eq("user_id", userId).gte("day", monday).lte("day", sunday),
    admin.from("food_logs").select("day, kcal, protein_g").eq("user_id", userId).gte("day", monday).lte("day", sunday),
    admin.from("profiles").select("target_kcal, protein_g").eq("id", userId).maybeSingle(),
    // Nutrition: the last 14 days, same as the Food tab.
    admin.from("food_logs").select("id, day, name, kcal, protein_g, carbs_g, fat_g, source").eq("user_id", userId).gte("day", addDays(monday, -7)).lte("day", sunday),
    admin.from("breaks").select("start_date, end_date, workouts_per_week").eq("user_id", userId).gte("end_date", histStart),
  ]);
  const sessions = (sessQ.data ?? []).filter((s) => s.status === "done");
  const ids = sessions.map((s) => s.id);

  let exRows: any[] = [];
  const setRows: any[] = [];
  if (ids.length) {
    const ex = await admin.from("session_exercises").select("id, session_id, exercise_id, skipped_reason, owed_cleared, exercises(name)").in("session_id", ids);
    exRows = ex.data ?? [];
    const seIds = exRows.map((e) => e.id);
    for (let i = 0; i < seIds.length; i += 200) {
      const st = await admin.from("session_sets").select("session_exercise_id, weight_kg, reps, done").in("session_exercise_id", seIds.slice(i, i + 200));
      setRows.push(...(st.data ?? []));
    }
  }
  const setsBySe = new Map<string, any[]>();
  for (const s of setRows) setsBySe.set(s.session_exercise_id, [...(setsBySe.get(s.session_exercise_id) ?? []), s]);
  const sessDate = new Map(sessions.map((s) => [s.id, s.session_date as string]));

  // Holiday mode, same rules as the app: kettlebell workouts on a break are never compared with gym weights,
  // and a week mostly on a break is judged against the target you set for it.
  const breaks = (breakQ.data ?? []) as { start_date: string; end_date: string; workouts_per_week: number }[];
  const breakOn = (day: string) => breaks.find((b) => b.start_date <= day && day <= b.end_date);
  const holidayIds = new Set(sessions.filter((s) => s.kind === "kettlebell" && breakOn(s.session_date)).map((s) => s.id));
  const weekBreaks = Array.from({ length: 7 }, (_, i) => breakOn(addDays(monday, i))).filter((b) => !!b);
  const holidayTarget = weekBreaks.length >= 4 ? weekBreaks[0]!.workouts_per_week : null;

  const thisWeek = sessions.filter((s) => s.session_date >= monday);
  const lastWeek = sessions.filter((s) => s.session_date >= addDays(monday, -7) && s.session_date < monday);

  // Volume (kg x reps) this week and last week.
  const volume = (list: any[]) => {
    const set = new Set(list.map((s) => s.id));
    let v = 0;
    for (const e of exRows) if (set.has(e.session_id) && !isAssisted(e.exercises?.name ?? "")) for (const s of setsBySe.get(e.id) ?? []) if (s.done) v += Number(s.weight_kg ?? 0) * Number(s.reps ?? 0);
    return v;
  };
  const volThis = volume(thisWeek), volLast = volume(lastWeek);

  // Lift movement: this week's top set vs the most recent earlier session with that exercise.
  const byExercise = new Map<string, { name: string; entries: { date: string; top: Top }[] }>();
  for (const e of exRows) {
    const top = topOf(setsBySe.get(e.id) ?? [], isAssisted(e.exercises?.name ?? ""));
    const date = sessDate.get(e.session_id);
    if (!top || !date || holidayIds.has(e.session_id)) continue;
    const k = e.exercise_id;
    const rec = byExercise.get(k) ?? { name: e.exercises?.name ?? "Exercise", entries: [] };
    rec.entries.push({ date, top });
    byExercise.set(k, rec);
  }
  type Move = { name: string; dir: "up" | "down" | "new" | "same"; from?: string; to: string; delta: number };
  const moves: Move[] = [];
  for (const { name, entries } of byExercise.values()) {
    const inWeek = entries.filter((x) => x.date >= monday).sort((a, b) => a.date.localeCompare(b.date));
    if (!inWeek.length) continue;
    const latest = inWeek[inWeek.length - 1].top;
    const before = entries.filter((x) => x.date < monday).sort((a, b) => b.date.localeCompare(a.date))[0]?.top;
    if (!before || before.kind !== latest.kind) { moves.push({ name, dir: "new", to: latest.label, delta: 0 }); continue; }
    const d = latest.value - before.value;
    moves.push({ name, dir: d > 0 ? "up" : d < 0 ? "down" : "same", from: before.label, to: latest.label, delta: d });
  }
  const ups = moves.filter((m) => m.dir === "up").sort((a, b) => b.delta - a.delta);
  const downs = moves.filter((m) => m.dir === "down").sort((a, b) => a.delta - b.delta);
  const news = moves.filter((m) => m.dir === "new");
  const owed = exRows.filter((e) => e.skipped_reason && !e.owed_cleared && (sessDate.get(e.session_id) ?? "") >= addDays(monday, -14))
    .map((e) => e.exercises?.name).filter(Boolean);

  // Sleep: night_of = the night before the morning it was logged. Week nights = Sun before .. Sat.
  const sleepRows = sleepQ.data ?? [];
  const sleepByNight = new Map(sleepRows.map((s) => [s.night_of as string, s]));
  const weekNights = Array.from({ length: 7 }, (_, i) => addDays(monday, i - 1)); // morning = Mon..Sun
  const sleepWeek = weekNights.map((n) => sleepByNight.get(n));
  const logged = sleepWeek.filter(Boolean) as any[];
  const avgSleep = logged.length ? logged.reduce((a, s) => a + Number(s.hours), 0) / logged.length : null;
  const shortNights = weekNights.map((n, i) => ({ i, s: sleepByNight.get(n) })).filter((x) => x.s && Number(x.s.hours) < SLEEP_GOAL);
  const lastWeekNights = Array.from({ length: 7 }, (_, i) => addDays(monday, i - 8)).map((n) => sleepByNight.get(n)).filter(Boolean) as any[];
  const avgSleepLast = lastWeekNights.length ? lastWeekNights.reduce((a, s) => a + Number(s.hours), 0) / lastWeekNights.length : null;
  const roughMornings = logged.filter((s) => ["groggy", "tired", "exhausted"].includes(s.wake_feeling)).length;

  // 4-week trend for the chart.
  const weeks = [3, 2, 1, 0].map((w) => {
    const start = addDays(monday, -7 * w), end = addDays(start, 6);
    const n = sessions.filter((s) => s.session_date >= start && s.session_date <= end).length;
    const nights = Array.from({ length: 7 }, (_, i) => sleepByNight.get(addDays(start, i - 1))).filter(Boolean) as any[];
    const sl = nights.length ? nights.reduce((a, s) => a + Number(s.hours), 0) / nights.length : null;
    return { label: w === 0 ? "This wk" : writtenDate(start), workouts: n, sleep: sl == null ? null : r1(sl) };
  });

  // Steps.
  const steps = (stepQ.data ?? []).filter((s) => s.day >= monday);
  const avgSteps = steps.length ? Math.round(steps.reduce((a, s) => a + s.steps, 0) / steps.length) : null;
  const stepsLast = (stepQ.data ?? []).filter((s) => s.day < monday);
  const avgStepsLast = stepsLast.length ? Math.round(stepsLast.reduce((a, s) => a + s.steps, 0) / stepsLast.length) : null;
  const stepDays = steps.length;

  // Weight: weigh-ins and scans together, newest first.
  const weights = [
    ...(weighQ.data ?? []).map((w) => ({ date: w.measured_on as string, kg: Number(w.weight_kg) })),
    ...(scanQ.data ?? []).map((s) => ({ date: s.scanned_on as string, kg: Number(s.weight_kg) })),
  ].sort((a, b) => b.date.localeCompare(a.date));
  const latestW = weights[0] ?? null;
  const prevW = weights.find((w) => latestW && w.date < latestW.date) ?? null;
  const weighedThisWeek = !!latestW && latestW.date >= monday;

  // Mind: this week's averages vs last week, and mood per day for the chart.
  const mindRows = (mindQ.data ?? []) as { day: string; mood: number; energy: number; anxiety: number }[];
  const mindWeek = mindRows.filter((m) => m.day >= monday);
  const mindLast = mindRows.filter((m) => m.day < monday);
  // Stored 1 to 10, shown out of 5, the same as the app.
  const avgOf = (xs: number[]) => (xs.length ? r1(xs.reduce((a, b) => a + b, 0) / xs.length / 2) : null);
  const mind = mindWeek.length ? {
    days: mindWeek.length,
    mood: avgOf(mindWeek.map((m) => m.mood)), energy: avgOf(mindWeek.map((m) => m.energy)), anxiety: avgOf(mindWeek.map((m) => m.anxiety)),
    moodLast: avgOf(mindLast.map((m) => m.mood)),
    byDay: Array.from({ length: 7 }, (_, i) => (mindWeek.find((m) => m.day === addDays(monday, i))?.mood ?? 0) / 2 || null),
  } : null;

  // Evening check-in: counts only, never a score. Plus one pattern: mood on training days vs rest days.
  const eves = (eveQ.data ?? []) as { day: string; enjoyed: number | null; connected: number | null; spoke_up: number | null; stress: number | null }[];
  const good = (v: number | null) => (v ?? 0) >= 3; // answers are 1-4; "Mostly"/"Yes" (or "OK"/"Well" for stress) count
  const trainedDays = new Set(sessions.map((x) => x.session_date));
  const moodTrain = mindWeek.filter((m) => trainedDays.has(m.day)).map((m) => m.mood);
  const moodRest = mindWeek.filter((m) => !trainedDays.has(m.day)).map((m) => m.mood);
  const evening = eves.length ? {
    days: eves.length,
    enjoyed: eves.filter((e) => good(e.enjoyed)).length,
    connected: eves.filter((e) => good(e.connected)).length,
    spokeUp: eves.filter((e) => good(e.spoke_up)).length,
    stressWell: eves.filter((e) => good(e.stress)).length,
  } : null;
  const moodSplit = moodTrain.length >= 2 && moodRest.length >= 2 ? { train: avgOf(moodTrain)!, rest: avgOf(moodRest)! } : null;

  // Food: full days only (1,000 kcal or more logged), protein days hit (within 5%), and average calories vs target.
  const fDays = new Map<string, { k: number; p: number }>();
  for (const f of (foodQ.data ?? []) as { day: string; kcal: number; protein_g: number | null }[]) {
    const t = fDays.get(f.day) ?? { k: 0, p: 0 };
    t.k += Number(f.kcal); t.p += Number(f.protein_g ?? 0);
    fDays.set(f.day, t);
  }
  const fullFood = [...fDays.values()].filter((x) => x.k >= 1000);
  const kT = profQ.data?.target_kcal == null ? null : Number(profQ.data.target_kcal);
  const pT = profQ.data?.protein_g == null ? null : Number(profQ.data.protein_g);
  const food = {
    days: fullFood.length,
    avgKcal: fullFood.length ? Math.round(fullFood.reduce((a, x) => a + x.k, 0) / fullFood.length) : null,
    proteinHit: pT ? fullFood.filter((x) => x.p >= pT * 0.95).length : null,
    targetKcal: kT,
  };
  const plate = analyzePlate((plateQ.data ?? []) as PlateRow[], { today: addDays(sunday, 1), targetKcal: kT, targetProtein: pT });

  // Next split day, from the latest Coach read.
  const nextLine = (coachQ.data?.[0]?.next_session ?? "").split("\n")[0].trim();
  const nextUp = nextLine.startsWith("Next up:") ? nextLine.replace(/^Next up:\s*/, "").replace(/\.$/, "") : null;

  return {
    monday, sunday, thisWeek, lastWeek, volThis, volLast, ups, downs, news, owed,
    sleepWeek, avgSleep, avgSleepLast, shortNights, logged, roughMornings, weeks, avgSteps, avgStepsLast, stepDays, latestW, prevW, weighedThisWeek, nextUp, mind, evening, moodSplit, food, plate, holidayTarget,
  };
}

// ---------- recommendations (Coach order: lifting, then sleep, weight in the background) ----------
function recommend(d: Awaited<ReturnType<typeof buildFor>>) {
  const recs: string[] = [];
  const n = d.thisWeek.length;

  // Lifting
  if (d.downs.length) {
    const m = d.downs[0];
    recs.push(`Win back ${m.name}. You dropped from ${m.from} to ${m.to}. Start at ${m.to} and get every rep before going back up.`);
  }
  if (d.owed.length) recs.push(`You skipped ${d.owed.slice(0, 2).join(" and ")}. Put ${d.owed.length > 1 ? "them" : "it"} back in this week.`);
  if (d.nextUp && recs.length < 2) recs.push(`Next up is ${d.nextUp}. Make it your first session this week.`);
  if (d.holidayTarget != null) {
    if (n < d.holidayTarget) recs.push(`Holiday week: ${n} of ${d.holidayTarget} workouts. Even a short one with the bell you have counts.`);
  } else if (n < 3) recs.push(`Only ${n} workout${n === 1 ? "" : "s"} last week. Book 4 into your calendar now, Monday to Thursday.`);
  else if (!d.downs.length && d.ups.length && recs.length < 2) {
    const m = d.ups[0];
    recs.push(`${m.name} went up to ${m.to}. Hold it there this week and make every set clean before adding more.`);
  }

  // Sleep
  if (d.logged.length < 4) {
    recs.push(`Sleep came through on ${d.logged.length} of 7 nights. Wear your watch to bed so the Coach can read your recovery.`);
  } else if ((d.avgSleep ?? 0) < SLEEP_GOAL || d.shortNights.length >= 2) {
    const days = d.shortNights.map((x) => LONG_DAY[x.i]).slice(0, 2);
    recs.push(`Sleep averaged ${r1(d.avgSleep!)}h. ${days.length ? `The short nights were before ${days.join(" and ")}. Get to bed 30 minutes earlier on those nights.` : "Aim for 7h every night."}`);
  } else if (d.roughMornings >= 3) {
    recs.push(`You hit your sleep hours but woke up groggy or tired ${d.roughMornings} times. Try no screens for the last 30 minutes before bed.`);
  }

  // Food: protein first, then eating far under target (muscle risk in a cut), then logging gaps.
  const fd = d.food;
  if (fd.days < 4) recs.push(`You logged full food days on ${fd.days} of 7. Log every day so the Coach can check your protein.`);
  else if (fd.targetKcal && fd.avgKcal != null && fd.avgKcal < fd.targetKcal * 0.8) recs.push(`You averaged ${fd.avgKcal.toLocaleString("en-US")} kcal against ${fd.targetKcal.toLocaleString("en-US")}. That far under can cost muscle: eat closer to target, especially on training days.`);
  else if (fd.proteinHit != null && fd.proteinHit < Math.ceil(fd.days / 2)) recs.push(`Protein hit on ${fd.proteinHit} of ${fd.days} days. Add a shake or Greek yogurt on the days you fall short.`);

  // Weight (background)
  if (!d.weighedThisWeek) recs.push(`Weigh in Monday morning so the trend stays honest.`);

  return recs.slice(0, 3);
}

function headline(d: Awaited<ReturnType<typeof buildFor>>) {
  const n = d.thisWeek.length, prev = d.lastWeek.length;
  const sleepOk = d.avgSleep != null && d.avgSleep >= SLEEP_GOAL;
  if (d.holidayTarget != null && n > 0) return n >= d.holidayTarget ? "Target hit on holiday. Well done." : "You showed up on holiday. That counts.";
  if (n >= 4 && sleepOk) return "Strong week. Keep it rolling.";
  if (n >= 4 && !sleepOk) return d.logged.length < 4 ? "Solid training. Sleep is a blind spot." : "Solid training. Sleep is the gap.";
  if (n > prev) return "More work than last week. Build on it.";
  if (n === 0) return "A week off. Let's get back to it.";
  return "Lighter week. Let's pick it back up.";
}

// ---------- charts (quickchart.io PNGs) ----------
function chartUrl(config: unknown, w = 520, h = 200) {
  return `https://quickchart.io/chart?w=${w}&h=${h}&devicePixelRatio=2&bkg=white&f=png&c=${encodeURIComponent(JSON.stringify(config))}`;
}
function sleepChart(d: Awaited<ReturnType<typeof buildFor>>) {
  const vals = d.sleepWeek.map((s) => (s ? Number(s.hours) : 0));
  return chartUrl({
    type: "bar",
    data: {
      labels: DAY,
      datasets: [
        { type: "line", label: "7h goal", data: DAY.map(() => SLEEP_GOAL), borderColor: C.mist, borderDash: [5, 4], borderWidth: 1.5, pointRadius: 0, fill: false },
        { label: "Sleep", data: vals, backgroundColor: vals.map((v) => (v === 0 ? "#E5E2DA" : v < SLEEP_GOAL ? C.ember : C.lagoon)), barPercentage: 0.7 },
      ],
    },
    options: {
      legend: { display: false },
      plugins: { datalabels: { display: false } },
      scales: {
        yAxes: [{ ticks: { min: 0, max: 10, stepSize: 2, fontColor: C.stone, fontSize: 11 }, gridLines: { color: "#EEEEEE", drawBorder: false } }],
        xAxes: [{ ticks: { fontColor: C.slate, fontSize: 11 }, gridLines: { display: false } }],
      },
    },
  });
}
function trendChart(d: Awaited<ReturnType<typeof buildFor>>) {
  return chartUrl({
    type: "bar",
    data: {
      labels: d.weeks.map((w) => w.label),
      datasets: [{ label: "Workouts", data: d.weeks.map((w) => w.workouts), backgroundColor: d.weeks.map((_, i) => (i === 3 ? C.king : "#B9D9E8")), barPercentage: 0.6 }],
    },
    options: {
      legend: { display: false },
      plugins: { datalabels: { anchor: "end", align: "end", color: C.navy, font: { size: 12, weight: "bold" } } },
      layout: { padding: { top: 18 } },
      scales: {
        yAxes: [{ display: false, ticks: { min: 0, suggestedMax: 6 } }],
        xAxes: [{ ticks: { fontColor: C.slate, fontSize: 11 }, gridLines: { display: false } }],
      },
    },
  }, 520, 160);
}

function moodChart(d: Awaited<ReturnType<typeof buildFor>>) {
  const vals = d.mind!.byDay;
  return chartUrl({
    type: "bar",
    data: { labels: DAY, datasets: [{ label: "Mood", data: vals.map((v) => v ?? 0), backgroundColor: vals.map((v) => (v == null ? "#E5E2DA" : v >= 3 ? "#27836B" : "#B43D3D")), barPercentage: 0.7 }] },
    options: {
      legend: { display: false },
      plugins: { datalabels: { display: false } },
      scales: {
        yAxes: [{ ticks: { min: 0, max: 5, stepSize: 1, fontColor: C.stone, fontSize: 11 }, gridLines: { color: "#EEEEEE", drawBorder: false } }],
        xAxes: [{ ticks: { fontColor: C.slate, fontSize: 11 }, gridLines: { display: false } }],
      },
    },
  }, 520, 160);
}
function eveningLines(d: Awaited<ReturnType<typeof buildFor>>) {
  const e = d.evening, ms = d.moodSplit;
  const lines: string[] = [];
  if (e) lines.push(`Evenings (${e.days} logged), days that went mostly or fully well: enjoyed something ${e.enjoyed}, real connection ${e.connected}, spoke up ${e.spokeUp}, handled stress ${e.stressWell}.`);
  if (ms) lines.push(ms.train > ms.rest ? `Mood ran higher on training days (${ms.train} vs ${ms.rest}).` : ms.train < ms.rest ? `Mood ran higher on rest days (${ms.rest} vs ${ms.train}).` : `Mood was the same on training and rest days.`);
  return lines;
}
function mindBlock(d: Awaited<ReturnType<typeof buildFor>>) {
  const m = d.mind;
  const ev = eveningLines(d);
  const evHtml = ev.length ? `<div style="font-size:13px;color:${C.navy};margin-top:10px;padding:0 4px;line-height:1.5;">${ev.join("<br>")}</div>` : "";
  if (!m) return ev.length ? `<tr><td style="padding:20px 20px 0;"><div style="font-size:14px;font-weight:700;color:${C.navy};padding:0 4px;">Mind this week</div>${evHtml}</td></tr>` : "";
  const md = m.moodLast != null ? delta(r1(m.mood! - m.moodLast)) : { t: `${m.days}/7 days logged`, c: C.stone };
  return `<tr><td style="padding:20px 20px 0;">
<div style="font-size:14px;font-weight:700;color:${C.navy};padding:0 4px;">Mind this week</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:4px;"><tr>
${statCell("Mood", `${m.mood}/5`, md.t, md.c)}
${statCell("Energy", `${m.energy}/5`, `${m.days} of 7 days`, C.stone)}
${statCell("Anxiety", `${m.anxiety}/5`, "lower is better", C.stone, "34%")}
</tr></table>
<div style="font-size:11px;color:${C.stone};margin-top:6px;padding:0 4px;">Mood by day · green = 3 or more · grey = no check-in</div>
<img src="${moodChart(d)}" width="512" alt="Mood each day this week, out of 5" style="display:block;width:100%;max-width:512px;height:auto;margin-top:6px;border:0;">
${evHtml}
</td></tr>`;
}

// ---------- nutrition (one swap, one best protein) ----------
function plateLines(d: Awaited<ReturnType<typeof buildFor>>) {
  const s = d.plate.swaps.find((x) => x.swap), b = d.plate.best.find((x) => !/whey|powder|shake|isolate/i.test(x.name));
  return [
    ...(s ? [`Easy swap: ${s.name} for ${s.swap}`] : []),
    ...(b ? [`Best protein: ${b.name}`] : []),
  ];
}
function plateBlock(d: Awaited<ReturnType<typeof buildFor>>) {
  const lines = plateLines(d);
  if (!lines.length) return "";
  return `<tr><td style="padding:16px 24px 0;">
<div style="font-size:14px;font-weight:700;color:${C.navy};">Nutrition</div>
${lines.map((l) => `<div style="font-size:13px;color:${C.navy};line-height:1.55;padding-top:4px;">${esc(l)}</div>`).join("")}
</td></tr>`;
}

// ---------- email ----------
function statCell(label: string, value: string, sub: string, subColor: string, width = "33%") {
  return `<td width="${width}" valign="top" style="padding:4px;"><div style="background:${C.cream};border-radius:8px;padding:10px 10px 9px;">
<div style="font-size:11px;color:${C.slate};">${label}</div>
<div style="font-size:20px;font-weight:700;color:${C.navy};line-height:1.3;">${value}</div>
<div style="font-size:11px;color:${subColor};">${sub}</div></div></td>`;
}
function delta(n: number, unit = "", invert = false) {
  if (!isFinite(n) || n === 0) return { t: "same as last wk", c: C.stone };
  const good = invert ? n < 0 : n > 0;
  return { t: `${n > 0 ? "+" : "−"}${Math.abs(n)}${unit} vs last wk`, c: good ? C.king : C.rust };
}

function renderEmail(d: Awaited<ReturnType<typeof buildFor>>, recs: string[], test: boolean) {
  const n = d.thisWeek.length;
  const wDelta = delta(n - d.lastWeek.length);
  const sDelta = d.avgSleep != null && d.avgSleepLast != null ? delta(r1(d.avgSleep - d.avgSleepLast), "h") : { t: `${d.logged.length}/7 nights logged`, c: C.stone };
  const liftsSub = d.downs.length
    ? { t: `${d.downs.length} down${d.news.length ? ` · ${d.news.length} new` : ""}`, c: C.rust }
    : { t: d.news.length ? `${d.news.length} new, none down` : "none down", c: C.stone };
  const stepVal = d.avgSteps != null ? d.avgSteps.toLocaleString("en-GB") : "—";
  const stepSub = d.avgSteps == null
    ? { t: "not logged", c: C.stone }
    : d.avgStepsLast != null
      ? (() => { const x = delta(Math.round((d.avgSteps! - d.avgStepsLast!) / 100) * 100); x.t = x.t.replace(/(\d)(\d{3})/, "$1,$2"); return { t: `a day · ${x.t}`, c: x.c }; })()
      : { t: `a day · ${d.stepDays} of 7 days logged`, c: C.stone };
  const wtVal = d.latestW ? `${r1(d.latestW.kg)}` : "—";
  const wtSub = d.latestW && d.prevW ? delta(r1(d.latestW.kg - d.prevW.kg), " kg", true) : { t: d.latestW ? `kg · ${writtenDate(d.latestW.date)}` : "not logged", c: C.stone };
  if (d.latestW && d.prevW) wtSub.t = `${wtSub.t.replace(" vs last wk", "")} since ${writtenDate(d.prevW.date)}`;

  const workoutList = d.thisWeek.map((s) => `${DAY[(new Date(s.session_date + "T12:00:00Z").getUTCDay() + 6) % 7]} ${esc(s.title ?? s.kind)}`).join(" · ");

  const moveRows = [
    ...d.ups.slice(0, 4).map((m) => [m.name, `${m.from} → ${m.to}`, C.king]),
    ...d.downs.slice(0, 2).map((m) => [m.name, `${m.from} → ${m.to}`, C.rust]),
    ...d.news.slice(0, Math.max(0, 5 - d.ups.length - d.downs.length)).map((m) => [m.name, `first time · ${m.to}`, C.stone]),
  ];
  const movesHtml = moveRows.length
    ? moveRows.map(([name, txt, col]) => `<tr><td style="padding:5px 0;font-size:13px;color:${C.navy};border-bottom:1px solid #EEE;">${esc(name)}</td><td align="right" style="padding:5px 0;font-size:13px;color:${col};border-bottom:1px solid #EEE;white-space:nowrap;">${esc(txt)}</td></tr>`).join("")
    : `<tr><td style="font-size:13px;color:${C.stone};padding:5px 0;">${d.holidayTarget != null ? "Holiday week. Your gym lifts will be waiting." : "Same weights as last time across the board."}</td></tr>`;

  const recsHtml = recs.map((r, i) => `<tr><td valign="top" style="font-size:13px;color:${C.king};font-weight:700;padding:4px 8px 4px 0;">${i + 1}</td><td style="font-size:13px;color:${C.navy};line-height:1.55;padding:4px 0;">${esc(r)}</td></tr>`).join("");

  const range = `${writtenDate(d.monday)} – ${writtenDate(d.sunday)}`;
  const html = `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"></head>
<body style="margin:0;padding:0;background:#F4F2EC;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F4F2EC;"><tr><td align="center" style="padding:20px 10px;">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;background:#FFFFFF;border-radius:12px;overflow:hidden;font-family:Montserrat,'Helvetica Neue',Arial,sans-serif;">
<tr><td style="background:${C.navy};padding:22px 24px 0;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td width="52" valign="middle"><a href="${APP}" style="text-decoration:none;"><img src="${APP}/icons/icon-v3-192.png" width="44" height="44" alt="Coltasi" style="display:block;width:44px;height:44px;border-radius:11px;border:0;"></a></td>
<td valign="middle" style="padding-left:12px;">
<div style="font-size:22px;font-weight:800;color:#FFFFFF;letter-spacing:-.2px;line-height:1.1;">Coltasi Fit</div>
<div style="font-size:12px;color:${C.lagoon};margin-top:3px;">Your weekly summary${test ? " · test" : ""}</div>
</td>
<td align="right" valign="middle" style="font-size:12px;color:#C9D3E3;white-space:nowrap;">${range.replace(" – ", " –<br>")}</td>
</tr></table>
<div style="height:1px;background:#2A4775;margin:20px 0 18px;line-height:1px;font-size:1px;">&nbsp;</div>
<div style="font-size:11px;color:${C.lagoon};letter-spacing:1px;font-weight:700;">THE WEEK IN ONE LINE</div>
<div style="font-size:26px;font-weight:800;color:#FFFFFF;line-height:1.2;margin-top:6px;padding-bottom:22px;">${esc(headline(d))}</div>
</td></tr>
<tr><td style="background:${C.ember};height:4px;line-height:4px;font-size:4px;">&nbsp;</td></tr>
<tr><td style="padding:18px 20px 4px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
${statCell("Workouts", String(n), wDelta.t, wDelta.c)}
${statCell("Lifts up", String(d.ups.length), liftsSub.t, liftsSub.c)}
${statCell("Avg sleep", d.avgSleep != null ? `${r1(d.avgSleep)}h` : "—", sDelta.t, sDelta.c, "34%")}
</tr></table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
${statCell("Steps", stepVal, stepSub.t, stepSub.c, "50%")}
${statCell("Weight", d.latestW ? `${wtVal} kg` : wtVal, wtSub.t.replace(/^kg · /, ""), wtSub.c, "50%")}
</tr></table>
${workoutList ? `<div style="font-size:12px;color:${C.stone};padding:8px 4px 0;">${workoutList}</div>` : ""}
</td></tr>
<tr><td style="padding:16px 24px 0;">
<div style="font-size:14px;font-weight:700;color:${C.navy};">This week, focus on</div>
<div style="background:${C.tint};border-left:3px solid ${C.king};padding:10px 14px;margin-top:8px;">
<table role="presentation" cellpadding="0" cellspacing="0">${recsHtml}</table></div>
</td></tr>
${plateBlock(d)}
${mindBlock(d)}
<tr><td style="padding:20px 24px 0;">
<div style="font-size:14px;font-weight:700;color:${C.navy};">Sleep, night by night</div>
<div style="font-size:11px;color:${C.stone};margin-top:2px;">Orange = under 7h · grey = not logged</div>
<img src="${sleepChart(d)}" width="512" alt="Sleep hours per night this week" style="display:block;width:100%;max-width:512px;height:auto;margin-top:6px;border:0;">
</td></tr>
<tr><td style="padding:18px 24px 0;">
<div style="font-size:14px;font-weight:700;color:${C.navy};">Lifts that moved</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:4px;">${movesHtml}</table>
</td></tr>
<tr><td style="padding:20px 24px 0;">
<div style="font-size:14px;font-weight:700;color:${C.navy};">Workouts, last 4 weeks</div>
<img src="${trendChart(d)}" width="512" alt="Workouts per week, last four weeks" style="display:block;width:100%;max-width:512px;height:auto;margin-top:6px;border:0;">
</td></tr>
<tr><td align="center" style="padding:24px 24px 26px;">
<a href="${APP}" style="display:inline-block;background:${C.king};color:#FFFFFF;font-size:14px;font-weight:700;text-decoration:none;padding:11px 22px;border-radius:8px;">Open Coltasi Fit</a>
</td></tr>
</table>
<div style="font-family:Arial,sans-serif;font-size:11px;color:${C.stone};padding:12px;">Sent every Sunday at 19:00 by Coltasi Fit.</div>
</td></tr></table></body></html>`;

  const text = [
    `${test ? "[Test] " : ""}Coltasi Fit, week of ${range}`, headline(d), "",
    `Workouts: ${n} (${wDelta.t})`, `Avg sleep: ${d.avgSleep != null ? r1(d.avgSleep) + "h" : "not logged"}`,
    `Weight: ${wtVal}`, ...(d.mind ? [`Mood: ${d.mind.mood}/5 (energy ${d.mind.energy}, anxiety ${d.mind.anxiety})`] : []), ...eveningLines(d), ...plateLines(d), "", "This week, focus on:", ...recs.map((r, i) => `${i + 1}. ${r}`), "", APP,
  ].join("\n");
  return { html, text, subject: `${test ? "[Test] " : ""}Your week: ${headline(d)}` };
}

async function send(to: string, mail: { subject: string; html: string; text: string }, key: string) {
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: FROM, to: [to], subject: mail.subject, html: mail.html, text: mail.text }),
  });
  const j = await r.json().catch(() => ({}));
  return { ok: r.ok, status: r.status, body: j };
}

Deno.serve(async (req) => {
  try {
    const { data: cron } = await admin.rpc("get_reminder_secret", { secret_name: "reminder_cron_secret" });
    if (!cron || req.headers.get("x-cron-secret") !== cron) return new Response("forbidden", { status: 403 });
    const key = Deno.env.get("RESEND_API_KEY");
    if (!key) return Response.json({ ok: false, error: "RESEND_API_KEY not set" }, { status: 500 });

    const url = new URL(req.url);
    const test = url.searchParams.get("test") === "1";
    const preview = url.searchParams.get("preview") === "1"; // build only, return HTML, send nothing
    const now = localParts();
    if (!test && !preview && !(now.dow === "Sun" && now.hour >= 19 && now.hour < 21)) {
      return Response.json({ ok: true, skipped: "outside Sunday 19:00-20:59 window", local: now });
    }
    const monday = mondayOf(now.date);

    // Everyone with something logged this week gets their own summary.
    const [s1, s2] = await Promise.all([
      admin.from("sessions").select("user_id").gte("session_date", monday),
      admin.from("sleep_logs").select("user_id").gte("night_of", addDays(monday, -1)),
    ]);
    const users = [...new Set([...(s1.data ?? []), ...(s2.data ?? [])].map((x) => x.user_id as string))];

    const results: any[] = [];
    for (const uid of users) {
      const d = await buildFor(uid, monday);
      const mail = renderEmail(d, recommend(d), test || preview);
      if (preview) return new Response(mail.html, { headers: { "Content-Type": "text/html; charset=utf-8" } });

      if (!test) {
        const { data: claimed } = await admin.from("reminder_log")
          .upsert({ user_id: uid, kind: "weekly_email", local_date: now.date }, { onConflict: "user_id,kind,local_date", ignoreDuplicates: true })
          .select();
        if (!claimed?.length) { results.push({ uid, skipped: "already sent" }); continue; }
      }
      const { data: u } = await admin.auth.admin.getUserById(uid);
      const to = u?.user?.email;
      if (!to) { results.push({ uid, error: "no email" }); continue; }
      const r = await send(to, mail, key);
      if (!r.ok && !test) await admin.from("reminder_log").delete().match({ user_id: uid, kind: "weekly_email", local_date: now.date });
      results.push({ to, ok: r.ok, status: r.status, id: r.body?.id, error: r.ok ? undefined : r.body });
    }
    return Response.json({ ok: true, week: monday, results });
  } catch (e) {
    return new Response(String((e as Error).message ?? e), { status: 500 });
  }
});
