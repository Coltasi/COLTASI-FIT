-- The kettlebells you have with you on each break, so the Coach only suggests weights you can pick up.
alter table public.breaks
  add column if not exists kettlebells_kg numeric[] not null default '{8,12}'
  check (cardinality(kettlebells_kg) between 1 and 20);
