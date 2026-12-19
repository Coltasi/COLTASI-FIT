-- Sleep to the minute: hours was numeric(3,1) (0.1 h = 6 min). Widen to 3 decimals (1 min = 0.0167 h). Existing values unchanged.
alter table public.sleep_logs alter column hours type numeric(5,3);
