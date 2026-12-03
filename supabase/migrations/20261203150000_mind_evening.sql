-- Evening check-in on Mind: four taps, no typing. Separate from the morning check-in so either can be
-- logged without the other. Every answer is optional; a tap saves that one answer.
create table public.mind_evenings (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  day date not null,
  enjoyed boolean,
  connected boolean,
  spoke_up boolean,
  stress text check (stress in ('badly', 'ok', 'well')),
  updated_at timestamptz not null default now(),
  primary key (user_id, day)
);

alter table public.mind_evenings enable row level security;
create policy "mind_evenings: own" on public.mind_evenings for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Evening reminder, on by default, at 21:00 local.
alter table public.profiles
  add column if not exists notify_evening boolean not null default true,
  add column if not exists evening_time time not null default '21:00';

alter table public.reminder_log drop constraint if exists reminder_log_kind_check;
alter table public.reminder_log add constraint reminder_log_kind_check
  check (kind in ('sleep', 'weigh_in', 'weigh_in_nudge', 'workout', 'weekly_email', 'evening'));
