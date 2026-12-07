-- Sleep stages from Garmin: light and awake time alongside the deep and REM already stored.
-- Applied via the Supabase MCP on 12-07-2026.
alter table public.garmin_days add column if not exists light_seconds integer;
alter table public.garmin_days add column if not exists awake_seconds integer;
