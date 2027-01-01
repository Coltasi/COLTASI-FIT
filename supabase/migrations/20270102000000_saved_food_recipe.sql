-- Dishes: the foods and amounts that went into a saved food, so it can be made again with different amounts. Empty for ordinary foods.
alter table public.saved_foods add column if not exists recipe jsonb;
