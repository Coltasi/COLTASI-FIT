-- Daily Stoic on Today: whether you read the day's entry, and your own one-line takeaway (the Coach reads it).
create table public.stoic_days (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  day date not null,
  read boolean not null default false,
  takeaway text check (char_length(takeaway) <= 300),
  updated_at timestamptz not null default now(),
  primary key (user_id, day)
);
alter table public.stoic_days enable row level security;
create policy "stoic_days: own" on public.stoic_days for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
