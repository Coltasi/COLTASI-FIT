-- Personal daily habits. Names live only in each user's own rows, never in the code.
create table public.habits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  kind text not null check (kind in ('build', 'cut')),
  source text check (source in ('breathwork', 'journaling')),
  line text check (char_length(line) <= 120),
  position int not null default 0,
  created_on date not null default current_date,
  unique (id, user_id)
);
create index habits_user_idx on public.habits (user_id);

create table public.habit_logs (
  habit_id uuid not null,
  user_id uuid not null default auth.uid(),
  day date not null,
  done boolean not null,
  primary key (habit_id, day),
  foreign key (habit_id, user_id) references public.habits (id, user_id) on delete cascade
);
create index habit_logs_user_day_idx on public.habit_logs (user_id, day);

alter table public.habits enable row level security;
alter table public.habit_logs enable row level security;
create policy "own habits" on public.habits for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own habit logs" on public.habit_logs for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
