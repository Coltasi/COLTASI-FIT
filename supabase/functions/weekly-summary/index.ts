/* eslint-disable @typescript-eslint/no-explicit-any -- Deno edge function: Supabase rows are untyped here. */
// Weekly summary email: Sunday 19:00 (Europe/Madrid), covering the last seven finished days (Sunday to Saturday), the same as the app.
// Called hourly on Sundays by pg_cron; only sends inside the 19:00-20:59 local window,
// and at most once per user per week (reminder_log kind 'weekly_email').
// POST ?test=1 (with the cron secret) sends this week's email right away, marked as a test. ?preview=1 returns the HTML and sends nothing.
// The numbers are worked out in week.ts and drawn in render.ts. ./shared holds copies of the app's rules (npm run sync:email).
import { createClient } from "npm:@supabase/supabase-js@2";
import { addDays, todayIn, weekStartOf } from "./shared/dates.ts";
import { renderEmail } from "./render.ts";
import { buildWeek, type Raw } from "./week.ts";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const TZ = "Europe/Madrid";
const FROM = "Coltasi Fit <coach@coltasi.com>";

function localParts(d = new Date()) {
  const f = new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "2-digit", weekday: "short", hourCycle: "h23" });
  const p = Object.fromEntries(f.formatToParts(d).map((x) => [x.type, x.value]));
  return { date: todayIn(TZ, d), hour: Number(p.hour), dow: p.weekday };
}

/** Every row, a page at a time. A failed query stops the email: wrong numbers are worse than none. */
async function all(page: (from: number, to: number) => PromiseLike<{ data: any[] | null; error: { message: string } | null }>): Promise<any[]> {
  const out: any[] = [];
  for (let i = 0; ; i += 1000) {
    const { data, error } = await page(i, i + 999);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if ((data ?? []).length < 1000) return out;
  }
}

async function load(uid: string, today: string): Promise<Raw> {
  const since = addDays(weekStartOf(today), -28); // the score looks back this far
  const rows = (table: string, cols: string, date: string, from: string) =>
    all((a, b) => admin.from(table).select(cols).eq("user_id", uid).gte(date, from).lte(date, today).order(date).order("id").range(a, b) as any);
  const [sessions, sleep, steps, food, scans, weighs, mind, evenings, sick, breaks, prof] = await Promise.all([
    all((a, b) => admin.from("sessions").select("id, kind, title, session_date").eq("user_id", uid).eq("status", "done")
      .gte("session_date", addDays(today, -97)).lte("session_date", today).order("session_date").order("id").range(a, b) as any),
    rows("sleep_logs", "night_of, hours", "night_of", since),
    rows("step_logs", "day, steps", "day", since),
    rows("food_logs", "id, day, name, kcal, protein_g, carbs_g, fat_g, source", "day", since),
    all((a, b) => admin.from("scans").select("scanned_on, weight_kg, body_fat_pct, fat_mass_kg, muscle_mass_kg").eq("user_id", uid)
      .not("weight_kg", "is", null).not("body_fat_pct", "is", null).order("scanned_on").order("id").range(a, b) as any),
    rows("weigh_ins", "measured_on", "measured_on", addDays(today, -7)),
    // Scores and the sick flag only. Medication, side effects and notes are never read here.
    all((a, b) => admin.from("mind_checkins").select("day, mood, energy, anxiety, sick").eq("user_id", uid).gte("day", addDays(today, -14)).lte("day", today).order("day").range(a, b) as any),
    all((a, b) => admin.from("mind_evenings").select("day, enjoyed, connected, spoke_up, stress").eq("user_id", uid).gte("day", addDays(today, -7)).lte("day", today).order("day").range(a, b) as any),
    all((a, b) => admin.from("skipped_days").select("day").eq("user_id", uid).eq("reason", "sick").gte("day", since).order("day").range(a, b) as any),
    all((a, b) => admin.from("breaks").select("start_date, end_date, workouts_per_week").eq("user_id", uid).gte("end_date", addDays(today, -97)).order("start_date").range(a, b) as any),
    admin.from("profiles").select("target_kcal, protein_g, phase, goal_body_fat_pct, target_rate_kg_week").eq("id", uid).maybeSingle(),
  ]);
  if (prof.error) throw new Error(prof.error.message);
  const exercises: Raw["exercises"] = [];
  const ids = sessions.map((s) => s.id);
  for (let i = 0; i < ids.length; i += 50) {
    const ex = await all((a, b) => admin.from("session_exercises")
      .select("session_id, exercise_id, skipped_reason, owed_cleared, exercises(name), session_sets(weight_kg, reps, done, effort)")
      .in("session_id", ids.slice(i, i + 50)).order("id").range(a, b) as any);
    exercises.push(...ex.map((e) => ({ ...e, name: e.exercises?.name ?? "Exercise", sets: e.session_sets ?? [] })));
  }
  const p = prof.data as any, num = (v: any) => (v == null ? null : Number(v));
  return {
    sessions, exercises, sleep, steps, food, scans, weighIns: weighs.map((w) => w.measured_on), mind, evenings, sickDays: sick.map((s) => s.day), breaks,
    goal: { phase: p?.phase ?? "", goalPct: num(p?.goal_body_fat_pct), targetRate: num(p?.target_rate_kg_week) }, kcalTarget: num(p?.target_kcal), proteinTarget: num(p?.protein_g),
  };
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
    const from = addDays(now.date, -7);

    // Everyone with something logged this week gets their own summary.
    const [s1, s2] = await Promise.all([
      admin.from("sessions").select("user_id").gte("session_date", from),
      admin.from("sleep_logs").select("user_id").gte("night_of", from),
    ]);
    const users = [...new Set([...(s1.data ?? []), ...(s2.data ?? [])].map((x) => x.user_id as string))];

    const results: any[] = [];
    for (const uid of users) {
      const mail = renderEmail(buildWeek(await load(uid, now.date), now.date), test || preview);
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
    return Response.json({ ok: true, from, results });
  } catch (e) {
    return new Response(String((e as Error).message ?? e), { status: 500 });
  }
});
