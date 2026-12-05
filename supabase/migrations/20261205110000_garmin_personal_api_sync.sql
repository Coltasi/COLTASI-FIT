-- Garmin Connect Personal API: one optional link per user (their own key), daily Garmin numbers,
-- and where a sleep row came from. Applied via the Supabase MCP on 12-05-2026.
create table public.garmin_links (
  user_id uuid primary key references auth.users(id) on delete cascade,
  api_key text not null,
  key_hint text,
  access_token text,
  token_expires_at timestamptz,
  connected_at timestamptz not null default now(),
  last_sync_at timestamptz,
  last_error text,
  last_error_at timestamptz
);
alter table public.garmin_links enable row level security;
-- The app can read status only; the key and token are service-role only (the garmin-sync function).
revoke all on public.garmin_links from anon, authenticated;
grant select (user_id, key_hint, connected_at, last_sync_at, last_error, last_error_at) on public.garmin_links to authenticated;
create policy "read own garmin link" on public.garmin_links for select to authenticated using (user_id = (select auth.uid()));

create table public.garmin_days (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  steps integer, kcal_total integer, kcal_active integer, kcal_resting integer,
  resting_hr integer, stress_avg integer, body_battery_max integer,
  sleep_seconds integer, deep_seconds integer, rem_seconds integer, sleep_score integer,
  updated_at timestamptz not null default now(),
  primary key (user_id, day)
);
alter table public.garmin_days enable row level security;
revoke all on public.garmin_days from anon;
grant select on public.garmin_days to authenticated;
create policy "read own garmin days" on public.garmin_days for select to authenticated using (user_id = (select auth.uid()));

alter table public.sleep_logs add column if not exists source text not null default 'manual';

-- Hourly sync for everyone who linked Garmin.
select cron.schedule('garmin-sync', '17 * * * *', $$
  select net.http_post(
    url := 'https://rxhizksxrfeutpzlzqto.supabase.co/functions/v1/garmin-sync',
    headers := jsonb_build_object('Content-Type','application/json','x-cron-secret',(select decrypted_secret from vault.decrypted_secrets where name = 'reminder_cron_secret')),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
$$);
