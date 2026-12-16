import { BackHeader } from "@/components/ui";
import { MuscleMap } from "@/components/muscle-map";
import { getContext } from "@/lib/data";
import { weekStartOf } from "@/lib/dates";
import { finisherLifts, type LiftSets } from "@/lib/muscle-map";

type Row = {
  finisher_done: boolean;
  finisher_moves: { name: string; sets?: number }[] | null;
  session_exercises: { exercises: { name: string } | null; session_sets: { done: boolean }[] | null }[] | null;
};

export default async function CoveragePage() {
  const { supabase, today } = await getContext();
  const { data } = await supabase
    .from("sessions")
    .select("finisher_done, finisher_moves, session_exercises(exercises(name), session_sets(done))")
    .eq("status", "done")
    .gte("session_date", weekStartOf(today))
    .overrideTypes<Row[], { merge: false }>();
  const rows = data ?? [];

  // Sets actually logged: a lift counts its done sets, the finisher counts whole when it was marked done.
  const lifts: LiftSets[] = [];
  for (const r of rows) {
    for (const e of r.session_exercises ?? []) {
      const n = (e.session_sets ?? []).filter((s) => s.done).length;
      if (e.exercises?.name && n > 0) lifts.push({ name: e.exercises.name, sets: n });
    }
    if (r.finisher_done && r.finisher_moves) lifts.push(...finisherLifts(r.finisher_moves));
  }

  return (
    <main className="screen" style={{ gap: 22 }}>
      <BackHeader href="/progress" label="Progress" title="Muscle coverage" />
      <p className="cap">Sets you logged this week, {rows.length} workout{rows.length === 1 ? "" : "s"} so far.</p>
      <div className="card" style={{ padding: "14px 14px 16px" }}>
        <MuscleMap lifts={lifts} mode="week" />
      </div>
    </main>
  );
}
