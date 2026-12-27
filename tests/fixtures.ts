import type { LiveProps } from "@/lib/offline/types";

const sets = (id: string, n: number) => Array.from({ length: n }, (_, k) => ({ id: `${id}-s${k + 1}`, set_no: k + 1, weight_kg: null, reps: null, done: false, effort: null }));
const last = (kg: number | null, reps: number) => ({ date: "2026-12-01", top: kg, sets: [{ weight_kg: kg, reps }, { weight_kg: kg, reps }] });
const lift = (id: string, name: string, kg: number | null) => ({
  id, exerciseId: `ex-${id}`, name, plan: "2 × 8–12", subFor: null, skipped: null, skill: false, added: false, last: last(kg, 8), coach: null, sets: sets(id, 2),
});

/** A small Push-style day: one barbell lift, one dumbbell lift, one kettlebell lift. */
export function workout(over: Partial<LiveProps["session"]> = {}): LiveProps {
  return {
    session: {
      id: "sess-1", kind: "split", title: "Push", warmup: "treadmill", warmup_min: 10, warmup_done: false,
      stretch: false, stretch_done: false, cooldown: true, cooldown_done: false, finisher: false, finisher_done: false, finisher_moves: [], ...over,
    },
    exercises: [lift("a", "Bench Press", 60), lift("b", "Incline Dumbbell Press", 22), lift("c", "Kettlebell Swing", 16)],
    candidates: [
      { id: "ex-row", name: "Seated Row", last: last(50, 10) },
      { id: "ex-fly", name: "Cable Fly", last: null },
    ],
    owed: [],
    initialOpen: null,
    units: "metric",
  };
}
