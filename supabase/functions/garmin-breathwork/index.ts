// Ticks the breathwork habit from activities saved on the watch. Separate from garmin-sync, which it leaves alone.
// Called by the Mind page with the signed-in user's JWT, or with x-cron-secret for every linked user.
import { createClient } from "npm:@supabase/supabase-js@2";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const PKEY = Deno.env.get("GARMIN_PROXY_KEY");
const HOST = PKEY ? "https://garmin-proxy.colin-724.workers.dev" : "https://personal.connectapi.garmin.com";
const PX: Record<string, string> = PKEY ? { "x-proxy-key": PKEY } : {};
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };
const json = (b: unknown, status = 200) => Response.json(b, { status, headers: CORS });

type Link = { user_id: string; api_key: string; access_token: string | null; token_expires_at: string | null };
type Activity = { startTimeLocal?: string; activityType?: { typeKey?: string } };

async function token(link: Link) {
  if (link.access_token && link.token_expires_at && +new Date(link.token_expires_at) - Date.now() > 3600e3) return link.access_token;
  const r = await fetch(`${HOST}/personalapitoken-service/personal-api/personal-api-key/token`, { method: "POST", headers: { Authorization: `ApiKey ${link.api_key}`, ...PX } });
  const text = (await r.text()).trim();
  if (!r.ok) throw new Error(`Garmin token error ${r.status}`);
  let access = text;
  try { const j = JSON.parse(text); access = j.access_token ?? j.accessToken ?? j.token ?? text; } catch { /* plain text */ }
  // Kept for next time, the same way garmin-sync keeps it.
  let exp = Date.now() + 23 * 3600e3;
  try { const p = JSON.parse(atob(access.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))); if (p.exp) exp = p.exp * 1000; } catch { /* keep default */ }
  await admin.from("garmin_links").update({ access_token: access, token_expires_at: new Date(exp).toISOString() }).eq("user_id", link.user_id);
  return access;
}

async function sync(link: Link) {
  const { data: habits } = await admin.from("habits").select("id").eq("user_id", link.user_id).eq("source", "breathwork");
  if (!habits?.length) return { days: 0, added: 0 };
  const from = new Date(Date.now() - 62 * 86400e3).toISOString().slice(0, 10);
  // Straight to Garmin: the proxy only exists for the token call and allows only the paths garmin-sync uses.
  const url = `https://personal.connectapi.garmin.com/activitylist-service/activities/search/activities?${new URLSearchParams({ start: "0", limit: "200", startDate: from })}`;
  const r = await fetch(url, { headers: { Authorization: `Bearer ${await token(link)}`, Accept: "application/json" } });
  if (!r.ok) throw new Error(`Garmin activities error ${r.status}: ${(await r.text()).slice(0, 160)}`);
  const list = (r.status === 204 ? [] : await r.json()) as Activity[];
  const days = [...new Set(list.filter((a) => a.activityType?.typeKey?.includes("breath")).map((a) => a.startTimeLocal?.slice(0, 10)).filter((d): d is string => !!d))];
  const rows = habits.flatMap((h) => days.map((day) => ({ habit_id: h.id, user_id: link.user_id, day, done: true })));
  const { data: had } = await admin.from("habit_logs").select("habit_id, day").eq("user_id", link.user_id).eq("done", true).gte("day", from);
  const added = rows.filter((r) => !had?.some((h) => h.habit_id === r.habit_id && h.day === r.day)).length;
  if (rows.length) {
    const { error } = await admin.from("habit_logs").upsert(rows, { onConflict: "habit_id,day" });
    if (error) throw new Error(error.message);
  }
  return { days: days.length, added, activities: list.length, types: [...new Set(list.map((a) => a.activityType?.typeKey))] };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const cols = "user_id, api_key, access_token, token_expires_at";
    const { data: secret } = await admin.rpc("get_reminder_secret", { secret_name: "reminder_cron_secret" });
    if (secret && req.headers.get("x-cron-secret") === secret) {
      const { data: links } = await admin.from("garmin_links").select(cols);
      const out = [];
      for (const l of (links ?? []) as Link[]) out.push(await sync(l).catch((e) => ({ error: String(e.message ?? e) })));
      return json({ out });
    }
    const jwt = (req.headers.get("authorization") ?? "").replace(/^Bearer /i, "");
    const { data: u } = jwt ? await admin.auth.getUser(jwt) : { data: { user: null } };
    if (!u?.user) return json({ error: "Sign in first." }, 401);
    const { data: link } = await admin.from("garmin_links").select(cols).eq("user_id", u.user.id).maybeSingle();
    if (!link) return json({ days: 0 });
    return json(await sync(link as Link));
  } catch (e) {
    return json({ error: String((e as Error).message ?? e) }, 500);
  }
});
