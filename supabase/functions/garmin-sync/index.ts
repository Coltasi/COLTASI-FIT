// Pulls steps, sleep and calories from the Garmin Connect Personal API.
// - Hourly via pg_cron (x-cron-secret): syncs the last 3 days for every linked user (body { days } for a backfill).
// - From the app (signed-in user's JWT), body { action }:
//     "connect"    { key }  checks the key with Garmin, stores it, backfills 90 days
//     "sync"                syncs the last 3 days now
//     "disconnect"          forgets the key (Garmin data already saved stays)
// The API key is only readable with the service role; the app can see the status columns only.
// Garmin's token endpoint rejects Supabase's IPs, so calls go through the garmin-proxy Cloudflare Worker
// when the GARMIN_PROXY_KEY secret is set. Without it, calls go to Garmin directly.
import { createClient } from "npm:@supabase/supabase-js@2";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const PROXY = "https://garmin-proxy.colin-724.workers.dev";
const PKEY = Deno.env.get("GARMIN_PROXY_KEY");
const HOST = PKEY ? PROXY : "https://personal.connectapi.garmin.com";
const PX: Record<string, string> = PKEY ? { "x-proxy-key": PKEY } : {};
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };

type Link = { user_id: string; api_key: string; access_token: string | null; token_expires_at: string | null };

const addDays = (iso: string, n: number) => { const d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
// Garmin's calendar dates are local; Madrid is the home zone. A day either side is re-synced anyway.
const todayLocal = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" }).format(new Date());

class GarminError extends Error { constructor(public status: number, msg: string) { super(msg); } }

async function secret(name: string) {
  const { data, error } = await admin.rpc("get_reminder_secret", { secret_name: name });
  if (error || !data) throw new Error(`missing secret ${name}`);
  return data as string;
}

/** Swaps the API key for a 24 h access token (plain-text JWT). */
async function mintToken(apiKey: string) {
  // Retries a couple of times on Garmin 5xx, and keeps Garmin's own message so a failure says why.
  let r!: Response, text = "";
  for (let attempt = 0; attempt < 3; attempt++) {
    r = await fetch(`${HOST}/personalapitoken-service/personal-api/personal-api-key/token`, { method: "POST", headers: { Authorization: `ApiKey ${apiKey}`, ...PX } });
    text = (await r.text()).trim();
    if (r.status < 500) break;
    await new Promise((res) => setTimeout(res, 1500 * (attempt + 1)));
  }
  if (!r.ok) {
    if (r.status === 401 || r.status === 403) throw new GarminError(r.status, "Garmin didn't accept that key. It may be mistyped, deleted or expired.");
    throw new GarminError(r.status, `Garmin token error ${r.status}: ${text.replace(/\s+/g, " ").slice(0, 160)}`);
  }
  let token = text;
  try { const j = JSON.parse(text); token = j.access_token ?? j.accessToken ?? j.token ?? text; } catch { /* plain text */ }
  let exp = Date.now() + 23 * 3600e3;
  try { const p = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))); if (p.exp) exp = p.exp * 1000; } catch { /* keep default */ }
  return { token, exp };
}

async function tokenFor(link: Link) {
  if (link.access_token && link.token_expires_at && +new Date(link.token_expires_at) - Date.now() > 3600e3) return link.access_token;
  const { token, exp } = await mintToken(link.api_key);
  await admin.from("garmin_links").update({ access_token: token, token_expires_at: new Date(exp).toISOString() }).eq("user_id", link.user_id);
  link.access_token = token;
  return token;
}

async function get(link: Link, path: string, params: Record<string, string>) {
  const url = `${HOST}${path}?${new URLSearchParams(params)}`;
  for (let attempt = 0; attempt < 2; attempt++) {
    const r = await fetch(url, { headers: { Authorization: `Bearer ${await tokenFor(link)}`, Accept: "application/json", ...PX } });
    if (r.status === 401 && attempt === 0) { link.access_token = null; continue; }
    if (r.status === 204) return null;
    if (!r.ok) throw new GarminError(r.status, `Garmin ${path} ${r.status}: ${(await r.text()).slice(0, 160)}`);
    return r.json();
  }
}

type Day = { day: string; steps?: number | null; kcal_total?: number | null; kcal_active?: number | null; kcal_resting?: number | null; resting_hr?: number | null; stress_avg?: number | null; body_battery_max?: number | null; sleep_seconds?: number | null; deep_seconds?: number | null; rem_seconds?: number | null; light_seconds?: number | null; awake_seconds?: number | null; sleep_score?: number | null };

/** Syncs [from, to] (inclusive) in 28-day chunks. Returns how many days came back. */
async function syncRange(link: Link, from: string, to: string) {
  const days = new Map<string, Day>();
  const at = (d: string) => days.get(d) ?? (days.set(d, { day: d }), days.get(d)!);
  // Garmin's reply shape isn't documented, so its rows are read loosely.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  type Raw = Record<string, any>;
  for (let a = from; a <= to; a = addDays(a, 28)) {
    const b = addDays(a, 27) < to ? addDays(a, 27) : to;
    const sum = await get(link, "/usersummary-service/v2/dailysummaries", { startDate: a, endDate: b });
    for (const s of (Array.isArray(sum) ? sum : sum?.data ?? []) as Raw[]) {
      if (!s?.calendarDate) continue;
      const d = at(s.calendarDate);
      d.steps = s.movement?.steps?.value ?? null;
      d.kcal_total = s.calories?.burnedTotal ?? null;
      d.kcal_active = s.calories?.burnedActive ?? null;
      d.kcal_resting = s.calories?.burnedResting ?? null;
      d.resting_hr = s.heartRate?.restingValue ?? null;
      d.stress_avg = s.stress?.avgLevel ?? null;
      d.body_battery_max = s.bodyBattery?.maxValue ?? null;
    }
    const sl = await get(link, "/sleep-service/sleep/dailySleepSummariesByDate", { startDate: a, endDate: b });
    for (const s of (Array.isArray(sl) ? sl : sl?.data ?? []) as Raw[]) {
      if (!s?.calendarDate || !s.sleepTimeSeconds) continue;
      const d = at(s.calendarDate);
      d.sleep_seconds = s.sleepTimeSeconds;
      d.deep_seconds = s.deepSleepSeconds ?? null;
      d.rem_seconds = s.remSleepSeconds ?? null;
      d.light_seconds = s.lightSleepSeconds ?? null;
      d.awake_seconds = s.awakeSleepSeconds ?? null;
      const o = s.sleepScores?.overall ?? s.sleepScores?.overallScore;
      d.sleep_score = typeof o === "object" ? o?.value ?? null : o ?? null;
    }
  }
  const rows = [...days.values()];
  if (!rows.length) return 0;
  const uid = link.user_id, now = new Date().toISOString();
  await admin.from("garmin_days").upsert(rows.map((r) => ({ ...r, user_id: uid, updated_at: now })), { onConflict: "user_id,day" });

  // Steps feed the app's step log. A typed number wins: the step_logs_keep_manual trigger skips this update for it.
  const steps = rows.filter((r) => r.steps != null && r.steps > 0).map((r) => ({ user_id: uid, day: r.day, steps: r.steps, source: "garmin", updated_at: now }));
  if (steps.length) await admin.from("step_logs").upsert(steps, { onConflict: "user_id,day" });

  // Sleep: Garmin files sleep under the morning you woke; the app files it under the night before.
  // Only hours are written, so how you woke up, flags and notes are kept.
  // A night whose hours you corrected yourself (source 'manual') is left alone: your number wins.
  let sleep = rows.filter((r) => r.sleep_seconds).map((r) => ({ user_id: uid, night_of: addDays(r.day, -1), hours: Math.round((r.sleep_seconds! / 3600) * 10) / 10, source: "garmin" }));
  if (sleep.length) {
    const { data: mine } = await admin.from("sleep_logs").select("night_of").eq("user_id", uid).eq("source", "manual").in("night_of", sleep.map((x) => x.night_of));
    const keep = new Set(((mine ?? []) as { night_of: string }[]).map((x) => x.night_of));
    sleep = sleep.filter((x) => !keep.has(x.night_of));
  }
  if (sleep.length) await admin.from("sleep_logs").upsert(sleep, { onConflict: "user_id,night_of" });

  // Daily burn for Food: average total calories over the last 14 finished days (needs 7).
  // A day the watch only half uploaded has less than a full day's resting burn, so it is left out.
  const today = todayLocal();
  const { data: burn } = await admin.from("garmin_days").select("kcal_total, kcal_resting").eq("user_id", uid).gte("day", addDays(today, -14)).lt("day", today).not("kcal_total", "is", null);
  const past = (burn ?? []) as { kcal_total: number; kcal_resting: number | null }[];
  const fullRest = Math.max(0, ...past.map((x) => x.kcal_resting ?? 0));
  const vals = past.filter((x) => x.kcal_total > 1200 && (x.kcal_resting == null || x.kcal_resting >= fullRest * 0.95)).map((x) => x.kcal_total);
  if (vals.length >= 7) await admin.from("profiles").update({ burn_kcal: Math.round(vals.reduce((s, v) => s + v, 0) / vals.length) }).eq("id", uid);

  return rows.length;
}

async function syncUser(link: Link, daysBack: number) {
  const to = todayLocal();
  try {
    const n = await syncRange(link, addDays(to, -daysBack), to);
    await admin.from("garmin_links").update({ last_sync_at: new Date().toISOString(), last_error: null, last_error_at: null }).eq("user_id", link.user_id);
    return { ok: true, days: n };
  } catch (e) {
    const msg = String((e as Error).message ?? e).slice(0, 300);
    await admin.from("garmin_links").update({ last_error: msg, last_error_at: new Date().toISOString() }).eq("user_id", link.user_id);
    return { ok: false, error: msg };
  }
}

const json = (b: unknown, status = 200) => Response.json(b, { status, headers: CORS });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    if (req.headers.get("x-cron-secret") === (await secret("reminder_cron_secret"))) {
      const { data: links } = await admin.from("garmin_links").select("user_id, api_key, access_token, token_expires_at");
      // The hourly run re-checks 3 days; a one-off backfill can pass { days } (up to 120).
      const cb = await req.json().catch(() => ({}));
      const back = Math.min(120, Math.max(3, Number(cb?.days) || 3));
      const out = [];
      for (const l of (links ?? []) as Link[]) out.push(await syncUser(l, back));
      return json({ users: out.length, out });
    }

    const token = (req.headers.get("authorization") ?? "").replace(/^Bearer /i, "");
    const { data: u } = token ? await admin.auth.getUser(token) : { data: { user: null } };
    if (!u?.user) return json({ error: "Sign in first." }, 401);
    const uid = u.user.id;
    const body = await req.json().catch(() => ({}));

    if (body.action === "connect") {
      const key = String(body.key ?? "").trim();
      if (key.length < 10) return json({ error: "That doesn't look like a Garmin key. Copy the whole key." }, 400);
      let minted;
      try { minted = await mintToken(key); } catch (e) { return json({ error: (e as Error).message }, 400); }
      await admin.from("garmin_links").upsert({
        user_id: uid, api_key: key, key_hint: key.slice(-4), access_token: minted.token, token_expires_at: new Date(minted.exp).toISOString(),
        connected_at: new Date().toISOString(), last_error: null, last_error_at: null,
      }, { onConflict: "user_id" });
      const { data: link } = await admin.from("garmin_links").select("user_id, api_key, access_token, token_expires_at").eq("user_id", uid).single();
      return json(await syncUser(link as Link, 90));
    }
    if (body.action === "sync") {
      const { data: link } = await admin.from("garmin_links").select("user_id, api_key, access_token, token_expires_at").eq("user_id", uid).maybeSingle();
      if (!link) return json({ error: "Garmin isn't connected." }, 400);
      return json(await syncUser(link as Link, 7));
    }
    if (body.action === "disconnect") {
      await admin.from("garmin_links").delete().eq("user_id", uid);
      return json({ ok: true });
    }
    return json({ error: "Unknown action" }, 400);
  } catch (e) {
    return json({ error: String((e as Error).message ?? e) }, 500);
  }
});
