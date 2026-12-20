-- Liquids can be logged in millilitres. Existing saved foods stay in grams.
alter table public.saved_foods
  add column if not exists unit text not null default 'g' check (unit in ('g', 'ml'));
