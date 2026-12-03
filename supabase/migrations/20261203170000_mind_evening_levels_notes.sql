-- Evening check-in: four-step answers instead of yes/no, a note per question, and the Coach's reflection.
alter table public.mind_evenings
  alter column enjoyed type smallint using (case when enjoyed then 4 when not enjoyed then 1 end),
  alter column connected type smallint using (case when connected then 4 when not connected then 1 end),
  alter column spoke_up type smallint using (case when spoke_up then 4 when not spoke_up then 1 end);
alter table public.mind_evenings drop constraint if exists mind_evenings_stress_check;
alter table public.mind_evenings
  alter column stress type smallint using (case stress when 'badly' then 1 when 'ok' then 3 when 'well' then 4 end);
alter table public.mind_evenings
  add constraint mind_evenings_enjoyed_check check (enjoyed between 1 and 4),
  add constraint mind_evenings_connected_check check (connected between 1 and 4),
  add constraint mind_evenings_spoke_up_check check (spoke_up between 1 and 4),
  add constraint mind_evenings_stress_check check (stress between 1 and 4),
  add column enjoyed_note text check (char_length(enjoyed_note) <= 1000),
  add column connected_note text check (char_length(connected_note) <= 1000),
  add column spoke_up_note text check (char_length(spoke_up_note) <= 1000),
  add column stress_note text check (char_length(stress_note) <= 1000),
  add column coach_note text,
  add column coach_at timestamptz;
