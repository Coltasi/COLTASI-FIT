-- "Want more?" mid-workout: a muscle group the user wants extra work on for a few weeks,
-- and an optional note for the Coach saved with the workout.
alter table public.profiles
  add column if not exists focus_group text check (focus_group in ('shoulders','back','chest','arms','legs','core')),
  add column if not exists focus_until date;
alter table public.sessions
  add column if not exists extra_note text check (length(extra_note) <= 300);
