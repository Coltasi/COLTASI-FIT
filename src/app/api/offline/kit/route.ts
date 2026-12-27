import { NextResponse } from "next/server";
import { getContext, getFinishers, getProgram } from "@/lib/data";
import { buildLiveProps, loadLiveShared } from "@/lib/live-props";
import type { SessionLiftRow } from "@/lib/rows";
import type { StartKit } from "@/lib/offline/kit";

/**
 * The start kit: every workout you can start, already laid out the way the workout screen draws it
 * (plan, last time, Coach calls). The phone keeps it so a workout can start with no signal.
 * Ids in it are placeholders; the phone gives each lift and set a real id when you tap Start.
 */
export async function GET() {
  const ctx = await getContext();
  const { supabase, today } = ctx;
  const [program, finishers, shared] = await Promise.all([getProgram(supabase), getFinishers(supabase), loadLiveShared(supabase, today)]);

  const days = await Promise.all(program.map(async (d) => {
    const lifts: SessionLiftRow[] = d.exercises.map((l, i) => ({
      id: `p${i}`, exercise_id: l.exercise_id, position: i + 1, target_sets: l.target_sets, rep_range: l.rep_range,
      sub_for: l.sub_for?.id ?? null, added: !!l.added, one_off: false, skipped_reason: null, skill: false,
      exercises: { name: l.name },
      session_sets: Array.from({ length: l.target_sets }, (_, k) => ({ id: `p${i}s${k}`, set_no: k + 1, weight_kg: null, reps: null, done: false, effort: null })),
    }) as unknown as SessionLiftRow);
    const props = await buildLiveProps(supabase, ctx, shared, {
      id: "draft", kind: d.program === "split" ? "split" : "kettlebell", title: d.name,
      warmup: null, warmup_min: 10, warmup_done: false, finisher: null, finisher_moves: null, finisher_done: false,
      stretch: false, stretch_done: false, cooldown: false, cooldown_done: false, edit_snapshot: null, lifts,
    });
    return {
      dayId: d.id, name: d.name, program: d.program,
      lifts: d.exercises.map((l) => ({ exerciseId: l.exercise_id, name: l.name, targetSets: l.target_sets, repRange: l.rep_range, subFor: l.sub_for?.id ?? null, added: !!l.added })),
      props,
    };
  }));
  const custom = await buildLiveProps(supabase, ctx, shared, {
    id: "draft", kind: "custom", title: "Custom workout",
    warmup: null, warmup_min: 10, warmup_done: false, finisher: null, finisher_moves: null, finisher_done: false,
    stretch: false, stretch_done: false, cooldown: false, cooldown_done: false, edit_snapshot: null, lifts: [],
  });

  const kit: StartKit = {
    builtAt: Date.now(),
    today,
    days,
    custom,
    finishers: finishers.map((f) => ({ name: f.name, moves: (f.moves ?? []).map((m) => ({ name: m.name, dose: m.dose, sets: m.sets })), isDefault: !!f.is_default })),
  };
  return NextResponse.json(kit, { headers: { "cache-control": "no-store" } });
}
