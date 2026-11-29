-- Mind tab: one daily check-in (mood, energy, anxiety, low mood, appetite, sex drive, breathwork,
-- journaling, side effects, private notes) plus the meds and supplements you take, with dose history
-- and a daily tick list. Starts empty: no Med tracker history is imported.

create table public.mind_checkins (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  day date not null,
  mood smallint not null check (mood between 1 and 10),
  energy smallint not null check (energy between 1 and 10),
  anxiety smallint not null check (anxiety between 1 and 10),
  depression smallint not null check (depression between 1 and 10),
  appetite smallint not null check (appetite between 1 and 10),
  sex_drive smallint check (sex_drive between 1 and 10),
  breathwork boolean not null default false,
  journaling boolean not null default false,
  side_effects text[] not null default '{}',
  notes text check (char_length(notes) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, day)
);

create table public.stack_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  kind text not null check (kind in ('medication', 'supplement')),
  dose numeric check (dose > 0),
  unit text check (char_length(unit) <= 20),
  timing text check (timing in ('morning', 'midday', 'evening', 'training', 'any')),
  started_on date not null,
  stopped_on date,
  created_at timestamptz not null default now()
);
create index stack_items_user on public.stack_items (user_id);

-- Every dose an item has had, newest last. A dose change adds a row; the item keeps the current dose.
create table public.stack_doses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  item_id uuid not null references public.stack_items (id) on delete cascade,
  dose numeric,
  unit text,
  from_date date not null,
  created_at timestamptz not null default now()
);
create index stack_doses_item on public.stack_doses (item_id);
create index stack_doses_user on public.stack_doses (user_id);

-- Ticked off today.
create table public.stack_ticks (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  item_id uuid not null references public.stack_items (id) on delete cascade,
  day date not null,
  primary key (item_id, day)
);
create index stack_ticks_user_day on public.stack_ticks (user_id, day);

alter table public.mind_checkins enable row level security;
alter table public.stack_items enable row level security;
alter table public.stack_doses enable row level security;
alter table public.stack_ticks enable row level security;

create policy "mind_checkins: own" on public.mind_checkins for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "stack_items: own" on public.stack_items for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "stack_doses: own" on public.stack_doses for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "stack_ticks: own" on public.stack_ticks for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
