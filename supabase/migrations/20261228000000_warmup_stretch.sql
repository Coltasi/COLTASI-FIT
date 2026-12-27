-- Stretching as a warm-up choice, alongside the machines.
alter table public.sessions drop constraint sessions_warmup_check;
alter table public.sessions add constraint sessions_warmup_check
  check (warmup in ('stairs', 'elliptical', 'treadmill', 'rower', 'stretch'));
