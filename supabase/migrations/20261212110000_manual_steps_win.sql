-- Steps you typed yourself win over Garmin's: a Garmin sync can't overwrite a 'manual' day.
-- Applied via the Supabase MCP on 12-12-2026.
create or replace function public.keep_manual_steps() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.source = 'manual' and new.source = 'garmin' then
    return null; -- skip this update, keep the typed number
  end if;
  return new;
end $$;

create trigger step_logs_keep_manual
  before update on public.step_logs
  for each row execute function public.keep_manual_steps();
