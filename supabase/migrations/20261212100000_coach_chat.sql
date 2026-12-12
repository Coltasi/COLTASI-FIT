-- Coach chat: the thread, plus the short note saved from what the user said about themselves.
create table if not exists public.coach_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  role text not null check (role in ('me','coach')),
  body text not null check (length(body) between 1 and 2000),
  note text check (length(note) <= 160),
  created_at timestamptz not null default now()
);
create index if not exists coach_messages_user_time_idx on public.coach_messages (user_id, created_at desc);
alter table public.coach_messages enable row level security;
create policy "coach_messages: owner" on public.coach_messages for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
