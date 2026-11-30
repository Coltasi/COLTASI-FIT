-- Daily calorie burn the user trusts (e.g. from a Garmin watch). When set, it replaces the app's TDEE estimate everywhere.
alter table public.profiles add column if not exists burn_kcal integer check (burn_kcal is null or (burn_kcal between 1000 and 6000));
