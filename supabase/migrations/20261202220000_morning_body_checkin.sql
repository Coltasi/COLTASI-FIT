-- Morning check-in: feeling sick, where it hurts, and an optional note. Feeds the Coach.
alter table public.mind_checkins
  add column if not exists sick boolean not null default false,
  add column if not exists pain_areas text[] not null default '{}',
  add column if not exists body_note text;
