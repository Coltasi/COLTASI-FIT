-- Offline outbox: one row per change the phone has synced, so a change sent twice is only applied once.
create table if not exists public.sync_ops (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  action text not null,
  created_at timestamptz not null default now()
);
create index if not exists sync_ops_user_id_idx on public.sync_ops(user_id);
alter table public.sync_ops enable row level security;
create policy "sync_ops own select" on public.sync_ops for select to authenticated using (user_id = (select auth.uid()));
create policy "sync_ops own insert" on public.sync_ops for insert to authenticated with check (user_id = (select auth.uid()));
