import { BackHeader, CoachMark } from "@/components/ui";
import { liftChange, type PlanSignals } from "@/components/coach-plan";
import { headline } from "@/lib/points";
import type { LiftSignal } from "@/lib/coach-signals";
import { RefreshRead } from "./refresh-read";
import { getContext, getProgram, getWeekState } from "@/lib/data";
import { addDays, mdyText, fmtMDY, weekStartOf } from "@/lib/dates";


/** A Coach read as stored. `signals` is what the read was built from (older reads may lack parts of it). */
type ReadRow = {
  id: string; kind: string; source_id: string | null; headline: string; lifting: string | null; weight: string | null;
  recovery: string | null; next_session?: string | null; model: string | null; created_at: string;
  signals: (PlanSignals & { lifts?: LiftSignal[] }) | null;
};

export default async function CoachPage() {
  const { supabase, today, units, tz } = await getContext();
  const programP = getProgram(supabase);
  const [, week, { data: reads }] = await Promise.all([
    programP,
    getWeekState(supabase, today, programP),
    supabase.from("coach_reads").select("*").order("created_at", { ascending: false }).limit(20),
  ]);
  const all = (reads ?? []) as ReadRow[];
  const latest = all[0];
  const dayIso = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date(iso));
  const time = (iso: string) => new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
  const days: [string, ReadRow[]][] = [];
  for (const r of all) {
    const d = dayIso(r.created_at);
    if (days.length && days[days.length - 1][0] === d) days[days.length - 1][1].push(r);
    else days.push([d, [r]]);
  }

  // Next move: the lifts the latest workout read changes, from the newest read that has lifts.
  const sigRead = all.find((r) => r.signals && Array.isArray(r.signals.lifts));
  const sig = sigRead?.signals ?? null;
  const lifts = (sig?.lifts ?? []) as LiftSignal[];
  const recs = lifts.map((l) => ({ l, c: liftChange(l, units) })).filter((x) => x.c);
  const holds = lifts.length - recs.length;
  const recFor = sig?.liftsFor as string | null | undefined;
  const nextName = week.nextDay?.name;
  const recWhen = recFor ? (recFor === nextName ? `For ${recFor}, your next session` : `For your next ${recFor}`) : "For your next session";
  const punchOf = (r: ReadRow) => (r.signals as { punch?: string | null } | null)?.punch ?? (headline(r.headline).head ?? r.headline).split(/(?<=[.!?])\s/)[0];

  const when = (r: ReadRow) => {
    const d = dayIso(r.created_at);
    return d === today ? time(r.created_at) : d === addDays(today, -1) ? "Yesterday" : fmtMDY(d);
  };
  // History: drop repeats of the line just above, then group by Sunday-start week.
  const rest: ReadRow[] = [];
  for (const r of all.slice(1)) if (!rest.length || punchOf(rest[rest.length - 1]) !== punchOf(r)) rest.push(r);
  const thisWk = weekStartOf(today);
  const weekLabel = (wk: string) => (wk === thisWk ? "This week" : wk === addDays(thisWk, -7) ? "Last week" : `Week of ${fmtMDY(wk)}`);
  const groups: [string, ReadRow[]][] = [];
  for (const r of rest) {
    const wk = weekStartOf(dayIso(r.created_at));
    if (groups.length && groups[groups.length - 1][0] === wk) groups[groups.length - 1][1].push(r);
    else groups.push([wk, [r]]);
  }
  const SHOW = 2;

  return (
    <main className="screen" style={{ paddingBottom: 220, gap: 20 }}>
      <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 12 }}>
        <BackHeader href="/progress" label="Progress" title="Coach reads" />
        {latest ? <RefreshRead /> : null}
      </div>

      {latest ? (
        <section className="feature" aria-label="Latest Coach read" style={{ padding: "22px 18px 20px", borderRadius: 22, gap: 0 }}>
          <p className="eyebrow" style={{ display: "flex", alignItems: "center", gap: 8 }}><CoachMark size={22} />Coach · {dayIso(latest.created_at) === today ? `today ${time(latest.created_at)}` : fmtMDY(dayIso(latest.created_at))}</p>
          <p className="disp" style={{ fontSize: 30, fontWeight: 800, lineHeight: 1.08, marginTop: 12 }}>{mdyText(punchOf(latest))}</p>
          {recs.length ? (
            <>
              {latest !== sigRead ? <p style={{ fontSize: 15, color: "var(--on-navy-muted)", marginTop: 16 }}>{recWhen}</p> : null}
              <div style={{ display: "grid", gap: 8, marginTop: latest !== sigRead ? 8 : 18 }}>
                {recs.map(({ l, c }) => (
                  <span key={l.name} style={{ display: "block", borderRadius: 12, padding: "12px 14px", fontSize: 17, fontWeight: 700, lineHeight: 1.3, color: "var(--navy)", background: c!.tone === "up" ? "#4fc59f" : "#f08a7a" }}>{l.name} {c!.short}</span>
                ))}
              </div>
              {holds > 0 ? <p style={{ fontSize: 16, color: "var(--on-navy-muted)", marginTop: 12 }}>Everything else stays the same</p> : null}
            </>
          ) : sig ? <p style={{ fontSize: 16, color: "var(--on-navy-muted)", marginTop: 16 }}>Same weights next time. Chase one more rep.</p> : null}
        </section>
      ) : (
        <div className="card cream" style={{ padding: 16, display: "flex", gap: 10 }}>
          <CoachMark />
          <p style={{ fontSize: 16, lineHeight: 1.45 }}>Finish a session or log a weigh-in and your first read appears here.</p>
        </div>
      )}

      {groups.length ? (
        <section aria-label="Earlier reads" style={{ display: "grid", gap: 18 }}>
          {groups.slice(0, SHOW).map(([wk, rs]) => <ReadGroup key={wk} label={weekLabel(wk)} rows={rs} when={when} punchOf={punchOf} units={units} />)}
          {groups.length > SHOW ? (
            <details className="older">
              <summary className="btn2" style={{ width: "100%", height: 52, fontSize: 17, color: "var(--navy)" }}>Show older reads</summary>
              <div style={{ display: "grid", gap: 18, marginTop: 18 }}>
                {groups.slice(SHOW).map(([wk, rs]) => <ReadGroup key={wk} label={weekLabel(wk)} rows={rs} when={when} punchOf={punchOf} units={units} />)}
              </div>
            </details>
          ) : null}
        </section>
      ) : null}
    </main>
  );
}

function ReadGroup({ label, rows, when, punchOf, units }: { label: string; rows: ReadRow[]; when: (r: ReadRow) => string; punchOf: (r: ReadRow) => string; units: "metric" | "imperial" }) {
  return (
    <div>
      <p className="lab" style={{ marginBottom: 2 }}>{label}</p>
      <div className="prows">
        {rows.map((r) => (
          <details key={r.id} className="readrow">
            <summary>
              <span style={{ flex: 1, minWidth: 0, fontSize: 17, fontWeight: 500, lineHeight: 1.35, color: "var(--navy)" }}>{mdyText(punchOf(r))}</span>
              <span className="cap" style={{ fontSize: 15, whiteSpace: "nowrap" }}>{when(r)}</span>
            </summary>
            <ReadDetail r={r} units={units} />
          </details>
        ))}
      </div>
    </div>
  );
}

/** What a read changed, shown as pills (workouts) or one short line (weigh-ins and scans). No paragraphs. */
function ReadDetail({ r, units }: { r: ReadRow; units: "metric" | "imperial" }) {
  const lifts = (r.signals?.lifts ?? []) as LiftSignal[];
  if (r.kind === "session" && lifts.length) {
    const ch = lifts.map((l) => ({ l, c: liftChange(l, units) })).filter((x) => x.c);
    return (
      <div style={{ marginTop: 12, display: "flex", flexWrap: "wrap", gap: 8 }}>
        {ch.map(({ l, c }) => <span key={l.name} className={`chipc ${c!.tone === "up" ? "up" : "down"}`}>{l.name} {c!.short}</span>)}
        <span className="chipc" style={{ background: "var(--tint-neutral)", color: "var(--muted)" }}>{lifts.length - ch.length} same</span>
      </div>
    );
  }
  const line = mdyText((r.weight ?? r.headline).split(/(?<=[.!?])\s/).slice(0, 2).join(" "));
  return <p style={{ marginTop: 10, fontSize: 16, lineHeight: 1.45 }}>{line}</p>;
}
