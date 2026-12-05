-- Not lifting today, from Train: a planned rest day, another sport, or a skip with a reason (note optional). The Coach reads it.
-- Skipping never moves the rotation: the skipped workout stays next. One skip per day.
create table public.skipped_days (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  day date not null,
  day_id uuid references public.program_days (id) on delete set null,
  day_name text,
  reason text not null check (reason in ('rest', 'sport', 'sick', 'sore', 'tired', 'time', 'travel', 'other')),
  note text,
  created_at timestamptz not null default now(),
  primary key (user_id, day)
);

alter table public.skipped_days enable row level security;
create policy "skipped_days: own" on public.skipped_days for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

