-- Exercise library cleanup (11 Dec 2026). Logged sets are never deleted: merged history is repointed.

-- 1. Rename, and share the merge target that only existed as a personal entry.
update exercises set name = 'Hip Thrust Machine', modality = 'machine' where name = 'Barbell Hip Thrust';
update exercises set created_by = null, modality = 'machine' where name = 'Smith Machine Front Squat';

-- 2. Merges.
create temp table ex_merge on commit drop as
select d.id as dup_id, c.id as canon_id
from (values
  ('Front Squat', 'Smith Machine Front Squat'),
  ('Front Squat Barbell', 'Smith Machine Front Squat'),
  ('Hamstring Machine Curl', 'Seated Hamstring Curl'),
  ('Incline Dumbbell Curls', 'Hanging Bicep Curls')
) m(dup, canon)
join exercises d on d.name = m.dup
join exercises c on c.name = m.canon and c.created_by is null;

do $$ begin
  if (select count(*) from ex_merge) <> 4 then raise exception 'expected 4 merges, got %', (select count(*) from ex_merge); end if;
end $$;

update session_exercises t set exercise_id = m.canon_id from ex_merge m where t.exercise_id = m.dup_id;
update session_exercises t set sub_for = m.canon_id from ex_merge m where t.sub_for = m.dup_id;
update plan_overrides t set exercise_id = m.canon_id from ex_merge m where t.exercise_id = m.dup_id;
update plan_overrides t set sub_for = m.canon_id from ex_merge m where t.sub_for = m.dup_id;
update program_exercises t set exercise_id = m.canon_id from ex_merge m where t.exercise_id = m.dup_id;
delete from exercises e using ex_merge m where e.id = m.dup_id;

-- 3. Take ab moves and retired exercises out of every workout day and saved day.
create temp table ex_out on commit drop as
select id from exercises where name in (
  'Bosu Round the World', 'Cable Oblique Extensions', 'Farmer Carry', 'Plank', 'Round the World', 'Seated Linear Leg Lift',
  'Suitcase Carry', 'V Leg Ups', 'Kettlebell Dead Bug', 'Kneeling Woodchopper', 'Kettlebell Overhead March',
  'Back Squat', 'Clean Front Squat', 'Dumbbell Step-Up', 'Kettlebell Reverse Lunge', 'Banded Push-Ups',
  'Kettlebell Floor Press', 'Half-Kneeling Kettlebell Press', 'Lying Face Pulls', 'Standing Overhead Press',
  'Hammer Curls', 'Kettlebell Curl', 'Glute Ham Raise', 'Single-Leg Press', 'Smith Machine Calf Raises',
  'Standing Iso Dumbbell Curls', 'Weighted Pull-Ups', 'Crow Pose', 'Single-Arm Iso DB Press',
  'Shoulder Press + Overhead Superset', 'Lying Face Pulls / Skull Crushers'
);
delete from program_exercises where exercise_id in (select id from ex_out);
delete from plan_overrides where exercise_id in (select id from ex_out);

-- 4. Holiday B gets two lifts that work with travel kettlebells.
insert into program_exercises (day_id, exercise_id, position, target_sets, rep_range)
select d.id, e.id,
       (select coalesce(max(position), 0) from program_exercises p where p.day_id = d.id) + v.n,
       3, v.reps
from program_days d
cross join (values (1, 'Kettlebell Clean and Press', '8–10'), (2, 'Single-Arm Kettlebell Row', '10–12')) v(n, name, reps)
join exercises e on e.name = v.name and e.created_by is null
where d.name = 'Holiday B: Upper + core'
  and not exists (select 1 from program_exercises p where p.day_id = d.id and p.exercise_id = e.id);

-- 5. Add the kept ab moves to the curated ab list.
update finishers f set moves = f.moves || coalesce((
  select jsonb_agg(jsonb_build_object('name', v.name, 'dose', '', 'sets', 3))
  from (values ('Bosu Round the World'), ('Cable Oblique Extensions'), ('Seated Linear Leg Lift'), ('Kettlebell Overhead March')) v(name)
  where not exists (select 1 from jsonb_array_elements(f.moves) m where lower(m->>'name') = lower(v.name))
), '[]'::jsonb)
where f.is_default and exists (select 1 from jsonb_array_elements(f.moves) m where m->>'name' = 'Round the Worlds');
