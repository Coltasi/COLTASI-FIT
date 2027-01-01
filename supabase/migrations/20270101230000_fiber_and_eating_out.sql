-- Fiber next to the macros (null = not known, kept apart from 0), and meals eaten out logged as estimates with where they were.
alter table public.saved_foods
  add column if not exists fiber_g numeric check (fiber_g >= 0 and fiber_g <= 500);
alter table public.food_logs
  add column if not exists fiber_g numeric check (fiber_g >= 0 and fiber_g <= 500),
  add column if not exists place text check (length(place) between 1 and 60);
alter table public.food_logs drop constraint if exists food_logs_source_check;
alter table public.food_logs add constraint food_logs_source_check
  check (source = any (array['manual', 'saved', 'barcode', 'photo', 'text', 'drink', 'out']));
create index if not exists food_logs_out_idx on public.food_logs (user_id, created_at desc) where source = 'out';
