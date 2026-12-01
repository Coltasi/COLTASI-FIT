import { BackHeader, CoachMark } from "@/components/ui";
import { IconCamera, IconKettlebell, IconScale } from "@/components/icons";
import { liftChange, type PlanSignals } from "@/components/coach-plan";
import { headline } from "@/lib/points";
import type { LiftSignal } from "@/lib/coach-signals";
import { RefreshRead } from "./refresh-read";
import { getContext, getProgram, getWeekState } from "@/lib/data";
import { addDays, dmyText, fmtDMY } from "@/lib/dates";

import { unit, w } from "@/lib/units";

/** A Coach read as stored. `signals` is what the read was built from (older reads may lack parts of it). */
type ReadRow = {
  id: string; kind: string; source_id: string | null; headline: string; lifting: string | null; weight: string | null;
  recovery: string | null; next_session?: string | null; model: string | null; created_at: string;
  signals: (PlanSignals & { lifts?: LiftSignal[] }) | null;
};

function ago(iso: string) {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 2) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  return `${Math.round(h / 24)} d ago`;
}

/** Each kind of read gets its own badge colour and icon, all from the brand palette. */
const KIND = {
  session: { label: "Workout", color: "var(--rust)", fg: "var(--rust)", icon: <IconKettlebell size={20} /> },
  weigh_in: { label: "Weigh-in", color: "var(--navy)", fg: "var(--navy)", icon: <IconScale size={20} /> },
  scan: { label: "Body scan", color: "#5a6f93", fg: "#5a6f93", icon: <IconCamera size={20} /> },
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

  return (
    <main className="screen" style={{ paddingBottom: 220, gap: 24 }}>
      <BackHeader href="/progress" label="Progress" eyebrow="What to change, and why" title="Coach reads" />

      <section className="card" aria-label="Your next move" style={{ padding: 18, display: "flex", flexDirection: "column", gap: 12, borderRadius: 18 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span style={{ width: 40, height: 40, borderRadius: 12, background: "var(--rust)", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center" }}><IconKettlebell size={22} /></span>
          <span>
            <span className="sec" style={{ display: "block", fontSize: 18 }}>Your next move</span>
            <span className="cap" style={{ display: "block", fontSize: 15 }}>{recs.length ? recWhen : sig ? "Repeat last time's weights and chase one more rep." : "Appears after your first logged workout."}</span>
          </span>
        </div>
        {recs.map(({ l, c }) => (
          <details key={l.name} className="move">
            <summary>
              <span style={{ flex: 1, minWidth: 0, fontSize: 17, fontWeight: 700 }}>{l.name}</span>
              <span className={`chipc ${c!.tone === "up" ? "up" : "down"}`}>{c!.short}</span>
            </summary>
            <p style={{ fontSize: 16, lineHeight: 1.45, marginTop: 10 }}>{l.line}</p>
            <p className="cap" style={{ marginTop: 6, fontSize: 15 }}>
              Last top set {l.top != null ? `${w(l.top, units)} ${unit(units)}` : "bodyweight"}{l.reps?.length ? ` × ${l.reps.join(", ")}` : ""}{l.repRange ? ` · target ${l.repRange} reps` : ""}
            </p>
          </details>
        ))}
        {recs.length && holds > 0 ? <p className="cap" style={{ fontSize: 15 }}>{holds} other {holds === 1 ? "lift stays" : "lifts stay"} the same as last time.</p> : null}
      </section>

      <section aria-label="Coach reads" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <h2 className="sec" style={{ fontSize: 18 }}>Every read</h2>
          {latest ? <RefreshRead /> : null}
        </div>
        {days.length ? days.map(([day, rs]) => (
          <div key={day} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <p className="lab" style={{ marginTop: 8 }}>{day === today ? "TODAY" : day === addDays(today, -1) ? "YESTERDAY" : fmtDMY(day)}</p>
            {rs.map((r) => {
              const k = KIND[r.kind as keyof typeof KIND] ?? KIND.weigh_in;
              const title = r.kind === "session" && r.signals && (r.signals as { sessionTitle?: string | null }).sessionTitle ? `${k.label} · ${(r.signals as { sessionTitle?: string | null }).sessionTitle}` : k.label;
              return (
                <details key={r.id} className="readcard">
                  <summary>
                    <span className="readbadge" style={{ background: k.color }} aria-label={title}>{k.icon}</span>
                    <span className="disp" style={{ flex: 1, minWidth: 0, fontSize: 17, fontWeight: 800, lineHeight: 1.25 }}>{dmyText(punchOf(r))}</span>
                    <span className="cap" style={{ fontSize: 15, whiteSpace: "nowrap" }}>{r.id === latest?.id ? ago(r.created_at) : time(r.created_at)}</span>
                  </summary>
                  <ReadDetail r={r} units={units} />
                </details>
              );
            })}
          </div>
        )) : (
          <div className="card cream" style={{ padding: 16, display: "flex", gap: 10 }}>
            <CoachMark />
            <p style={{ fontSize: 16, lineHeight: 1.45 }}>Finish a session or log a weigh-in and your first read appears here.</p>
          </div>
        )}
      </section>
    </main>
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
  const line = dmyText((r.weight ?? r.headline).split(/(?<=[.!?])\s/).slice(0, 2).join(" "));
  return <p style={{ marginTop: 10, fontSize: 16, lineHeight: 1.45 }}>{line}</p>;
}
