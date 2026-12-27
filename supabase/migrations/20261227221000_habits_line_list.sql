-- One line per row, shown in turn.
alter table public.habits drop constraint habits_line_check;
alter table public.habits add constraint habits_line_check check (char_length(line) <= 1000);
