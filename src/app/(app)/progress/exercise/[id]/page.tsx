import { isAssisted, score, topKg } from "@/lib/load";
import { notFound } from "next/navigation";
import { BackHeader } from "@/components/ui";
import { getContext } from "@/lib/data";
import { fmtDate } from "@/lib/dates";
import { unit, w } from "@/lib/units";
import { getLiftHistory, gymSessions } from "@/lib/lifts";
import { LiftChart } from "./lift-chart";
import { liftChange } from "@/components/coach-plan";
import type { LiftSignal } from "@/lib/coach-signals";

function StatRow({ color, ink = "#fff", label, note, value }: { ink?: string; color: string; label: string; note: string; value: string }) {
  return (
    <div style={{ background: color, color: ink, borderRadius: 16, padding: "14px 16px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
      <div style={{ minWidth: 0 }}>
        <p style={{ fontSize: 17, fontWeight: 700 }}>{label}</p>
        <p style={{ fontSize: 15, marginTop: 2 }}>{note}</p>
      </div>
      <p className="num" style={{ fontSize: 28, whiteSpace: "nowrap", color: ink }}>{value}</p>
    </div>
  );
}

/** The card sits on the lift's own page, so drop the lift name from the start of the Coach line. */
function withoutName(line: string, name: string) {
  if (!line.toLowerCase().startsWith(`${name.toLowerCase()}:`)) return line;
  const rest = line.slice(name.length + 1).trim();
  return rest.charAt(0).toUpperCase() + rest.slice(1);
}

export default async function ExercisePage({ params, searchParams }: PageProps<"/progress/exercise/[id]">) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const fromOverview = sp.from === "overview";
  const { supabase, units } = await getContext();
  const [{ data: ex }, [hist], { data: reads }] = await Promise.all([
    supabase.from("exercises").select("id, name, modality").eq("id", id).single(),
    getLiftHistory(supabase, id),
    supabase.from("coach_reads").select("signals, created_at").not("signals", "is", null).order("created_at", { ascending: false }).limit(15),
  ]);
  if (!ex) notFound();
  // The history lists every session; the numbers and the chart leave out holiday ones.
  const all = hist?.sessions ?? [];
  const sessions = gymSessions(all);
  type Top = { date: string; top: number; sets: { weight_kg: number | null; reps: number | null }[] };
  const tops = sessions.filter((s) => s.top != null) as Top[];
  const assisted = isAssisted(ex.name);
  const best = topKg(tops.map((s) => s.top), assisted);
  const bestS = best != null ? tops.find((s) => s.top === best)! : null;
  const firstS = tops[0] ?? null;
  const latestS = sessions.at(-1) ?? null;
  let runningBest = -Infinity;
  const prDates = new Set<string>();
  for (const s of tops) if (score(s.top, assisted) > runningBest) { if (runningBest !== -Infinity) prDates.add(s.date); runningBest = score(s.top, assisted); }
  // Logged, but never with a weight: a bodyweight lift. Progress there is reps, not load.
  const bw = best == null && sessions.length > 0;
  const repsOf = (s: { sets: { reps: number | null }[] }) => s.sets.reduce((n, z) => n + (z.reps ?? 0), 0);
  const bestReps = sessions.length ? Math.max(...sessions.map((s) => Math.max(0, ...s.sets.map((z) => z.reps ?? 0)))) : null;

  // Estimated one-rep max (Epley) from the heaviest set of 1 to 12 reps. Labelled an estimate, loaded lifts only.
  let e1rm: number | null = null;
  for (const s of assisted ? [] : tops) for (const z of s.sets) {
    const kgv = Number(z.weight_kg), r = z.reps ?? 0;
    if (kgv > 0 && r >= 1 && r <= 12) e1rm = Math.max(e1rm ?? 0, kgv * (1 + r / 30));
  }

  // The Coach's latest call on this lift, matched by name. Holiday workouts say nothing about gym weights.
  let call: LiftSignal | null = null;
  for (const r of (reads ?? []) as { signals: { lifts?: LiftSignal[]; holidayWorkout?: boolean } | null }[]) {
    if (r.signals?.holidayWorkout) continue;
    call = r.signals?.lifts?.find((l) => l.name.toLowerCase() === ex.name.toLowerCase()) ?? null;
    if (call) break;
  }
  const change = call ? liftChange(call, units) : null;
  const u = unit(units);

  return (
    <main className="screen" style={{ gap: 22 }}>
      <BackHeader href={fromOverview ? "/" : "/progress/lifting"} label={fromOverview ? "Today" : "Strength"} eyebrow="Exercise analytics" title={ex.name} />

      {!sessions.length ? (
        <div className="card" style={{ padding: 18 }}>
          <p className="ln">Not logged yet</p>
          <p className="cap" style={{ marginTop: 4 }}>Log this lift in a workout and its history starts here.</p>
        </div>
      ) : (
        <section className="feature">
          <p className="eyebrow">{bw ? "Most reps in one set" : assisted ? "Least help so far" : "Heaviest weight so far"}</p>
          <p className="feature-title" style={{ fontSize: 48 }}>{bw ? `${bestReps} reps` : `${w(best!, units)} ${u}`}</p>
          {bw ? (
            <p style={{ fontSize: 16, color: "var(--on-navy-muted)" }}>Bodyweight lift, so progress is reps, not weight.</p>
          ) : (
            <>
              <p style={{ fontSize: 16, color: "var(--on-navy-muted)" }}>Lifted on <span style={{ whiteSpace: "nowrap" }}>{fmtDate(bestS!.date)}</span></p>
              {firstS && score(best!, assisted) > score(firstS.top, assisted) ? (
                <p style={{ alignSelf: "flex-start", background: "var(--lagoon)", color: "var(--ink-fixed)", borderRadius: 14, padding: "6px 12px", fontSize: 15, fontWeight: 700 }}>
                  {assisted ? `${w(firstS.top - best!, units)} ${u} less help` : `Up ${w(best! - firstS.top, units)} ${u}`} since your first session
                </p>
              ) : null}
            </>
          )}
        </section>
      )}

      {sessions.length ? (
        <div style={{ display: "grid", gap: 10 }}>
          <StatRow color="#1b6f89" label="Last workout" note={fmtDate(latestS!.date)}
            value={bw ? `${Math.max(0, ...latestS!.sets.map((z) => z.reps ?? 0))} reps` : latestS?.top != null ? `${w(latestS.top, units)} ${u}` : "–"} />
          <StatRow color="#b44824" label={bw || assisted ? "Total reps" : "One-rep max"} note={bw || assisted ? "Last workout, all sets" : "Estimate of your single heaviest lift"}
            value={bw || assisted ? `${repsOf(latestS!)}` : e1rm ? `${w(Math.round(e1rm * 2) / 2, units)} ${u}` : "–"} />
          <StatRow color="#f1ddcf" ink="#17315a" label="Times trained" note={bw ? "Workouts with this lift" : `Set a new best ${prDates.size} ${prDates.size === 1 ? "time" : "times"}`}
            value={`${all.length}`} />
        </div>
      ) : null}

      {call ? (
        <div className="card" style={{ padding: "14px 16px", display: "flex", gap: 10, background: "var(--tint-ember)", borderColor: "var(--ember)" }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/coltasi-bird.svg" alt="" width={28} height={28} style={{ flexShrink: 0 }} />
          <div>
            <p className="ln">Coach: {change ? change.text : "repeat last time's weight"}</p>
            <p style={{ fontSize: 15, lineHeight: 1.45, marginTop: 4 }}>{withoutName(call.line, ex.name)}</p>
          </div>
        </div>
      ) : null}

      {tops.length > 1 ? (
        <LiftChart assisted={assisted} units={units} points={tops.map((s) => ({ date: s.date, top: s.top, reps: s.sets.map((z) => z.reps), pr: prDates.has(s.date) }))} />
      ) : null}
      {sessions.length && sessions.length < 3 ? (
        <p className="cap">Only {sessions.length} {sessions.length === 1 ? "session" : "sessions"} so far. A trend means more after a few more.</p>
      ) : null}

      {sessions.length ? (
        <section>
          <h2 className="sec" style={{ marginBottom: 4 }}>Session history</h2>
          <div style={{ display: "grid", gridTemplateColumns: "98px minmax(0,1fr) 64px", gap: 8, padding: "8px 8px", borderBottom: "1px solid var(--line-strong)" }}>
            <span className="lab">Date</span><span className="lab">Reps per set</span><span className="lab" style={{ textAlign: "right" }}>{bw ? "Total" : assisted ? `Help ${u}` : `Top ${u}`}</span>
          </div>
          {[...all].reverse().map((s, i) => (
            <div key={i} style={{ display: "grid", gridTemplateColumns: "98px minmax(0,1fr) 64px", gap: 8, alignItems: "center", padding: "12px 8px", borderBottom: "1px solid var(--line-strong)", background: !s.holiday && prDates.has(s.date) ? "var(--tint-ember)" : undefined }}>
              <span style={{ fontSize: 15, fontWeight: 600, lineHeight: 1.3 }}>{fmtDate(s.date)}</span>
              <span style={{ fontSize: 15, color: "var(--muted)", fontVariantNumeric: "tabular-nums" }}>
                {s.sets.map((z) => z.reps ?? "?").join(", ")}
                {s.holiday ? <span className="tag neutral" style={{ display: "table", marginTop: 4 }}>Holiday</span> : prDates.has(s.date) ? <span className="tag" style={{ display: "table", marginTop: 4, background: "var(--rust)", color: "#fff", whiteSpace: "nowrap" }}>New best</span> : null}
              </span>
              <span className="num" style={{ fontSize: 17, textAlign: "right" }}>{bw ? repsOf(s) : s.top != null ? w(s.top, units) : "–"}</span>
            </div>
          ))}
        </section>
      ) : null}
    </main>
  );
}
