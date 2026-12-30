import { BackHeader, CoachMark } from "@/components/ui";
import { IconCamera, IconKettlebell, IconScale, IconSun } from "@/components/icons";
import { liftChange, type PlanSignals } from "@/components/coach-plan";
import { headline } from "@/lib/points";
import type { LiftSignal } from "@/lib/coach-signals";
import { RefreshRead } from "./refresh-read";
import { getContext, getProgram, getWeekState } from "@/lib/data";
import { addDays, writeDates, fmtDate } from "@/lib/dates";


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
  // On a break the gym lifts wait, so their changes stay out of the way until you're back.
  const lifts = week.brk ? [] : (sig?.lifts ?? []) as LiftSignal[];
  const recs = lifts.map((l) => ({ l, c: liftChange(l, units) })).filter((x) => x.c);
  const holds = lifts.length - recs.length;
  const recFor = sig?.liftsFor as string | null | undefined;
  const nextName = week.nextDay?.name;
  const recWhen = recFor ? (recFor === nextName ? `For ${recFor}, your next session` : `For your next ${recFor}`) : "For your next session";
  const punchOf = (r: ReadRow) => (r.signals as { punch?: string | null } | null)?.punch ?? (headline(r.headline).head ?? r.headline).split(/(?<=[.!?])\s/)[0];

  // History, by day. Reads of the same kind in a row on one day fold into one row ("3 similar reads").
  const kindOf = (r: ReadRow) => readKind(r);
  const dayLabel = (d: string) => (d === today ? "Today" : d === addDays(today, -1) ? "Yesterday" : fmtDate(d));
  const groups: [string, Folded[]][] = [];
  for (const r of all.slice(1)) {
    const d = dayIso(r.created_at);
    if (!groups.length || groups[groups.length - 1][0] !== d) groups.push([d, []]);
    const list = groups[groups.length - 1][1];
    const prev = list[list.length - 1];
    if (prev && kindOf(prev.r).key === kindOf(r).key && r.kind !== "session") prev.n++;
    else list.push({ r, n: 1 });
  }
  const SHOW = 2;

  return (
    <main className="screen" style={{ paddingBottom: 220, gap: 20 }}>
      <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 12 }}>
        <BackHeader toTab href="/progress" label="Progress" title="Past Coach messages" />
        {latest ? <RefreshRead /> : null}
      </div>

      {latest ? (
        <section className="feature" aria-label="Latest Coach read" style={{ padding: "22px 18px 20px", borderRadius: 22, gap: 0 }}>
          <p className="eyebrow" style={{ display: "flex", alignItems: "center", gap: 8 }}><CoachMark size={22} />Coach · {dayIso(latest.created_at) === today ? `today ${time(latest.created_at)}` : fmtDate(dayIso(latest.created_at))}</p>
          <p className="disp" style={{ fontSize: 30, fontWeight: 800, lineHeight: 1.08, marginTop: 12 }}>{writeDates(punchOf(latest))}</p>
          {recs.length ? (
            <>
              {latest !== sigRead ? <p style={{ fontSize: 15, color: "var(--on-navy-muted)", marginTop: 16 }}>{recWhen}</p> : null}
              <div style={{ display: "grid", gap: 10, marginTop: latest !== sigRead ? 8 : 18 }}>
                {recs.map(({ l, c }) => {
                  const rest = c!.short.replace(/^[↑↓]\s*/, "");
                  const up = c!.tone === "up";
                  return (
                    <p key={l.name} style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 18, fontWeight: 600, lineHeight: 1.3 }}>
                      <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke={up ? "#4fc59f" : "#f5a08f"} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>{up ? <path d="M12 19V5M5 12l7-7 7 7" /> : <path d="M12 5v14M19 12l-7 7-7-7" />}</svg>
                      <span>{/kg|lb/.test(rest) ? `${l.name} to ${rest}` : `${l.name}: ${rest.toLowerCase()}`}</span>
                    </p>
                  );
                })}
              </div>
              {holds > 0 ? <p style={{ fontSize: 16, color: "var(--on-navy-muted)", marginTop: 12 }}>Everything else stays the same</p> : null}
            </>
          ) : sig ? <p style={{ fontSize: 16, color: "var(--on-navy-muted)", marginTop: 16 }}>{week.brk ? "You're on a break. Showing up is what counts." : "Same weights next time. Chase one more rep."}</p> : null}
        </section>
      ) : (
        <div className="card cream" style={{ padding: 16, display: "flex", gap: 10 }}>
          <CoachMark />
          <p style={{ fontSize: 16, lineHeight: 1.45 }}>Finish a session or log a weigh-in and your first read appears here.</p>
        </div>
      )}

      {groups.length ? (
        <section aria-label="Earlier reads" style={{ display: "grid", gap: 18 }}>
          {groups.slice(0, SHOW).map(([d, rs]) => <ReadGroup key={d} label={dayLabel(d)} rows={rs} time={time} punchOf={punchOf} units={units} />)}
          {groups.length > SHOW ? (
            <details className="older">
              <summary className="btn2" style={{ width: "100%", height: 52, fontSize: 17, color: "var(--navy)" }}>Show older reads</summary>
              <div style={{ display: "grid", gap: 18, marginTop: 18 }}>
                {groups.slice(SHOW).map(([d, rs]) => <ReadGroup key={d} label={dayLabel(d)} rows={rs} time={time} punchOf={punchOf} units={units} />)}
              </div>
            </details>
          ) : null}
        </section>
      ) : null}
    </main>
  );
}

type Folded = { r: ReadRow; n: number };

/** What triggered a read, as an icon, a colour and a short title. */
function readKind(r: ReadRow): { key: string; title: string; icon: "lift" | "scale" | "sick" | "sun" | "scan"; fg: string; bg: string } {
  const sig = r.signals as { sessionTitle?: string | null; checkIn?: { feel?: string | null; pains?: string[] } | null } | null;
  if (r.kind === "session") return { key: `s-${r.id}`, title: sig?.sessionTitle ?? "Workout", icon: "lift", fg: "var(--good-text)", bg: "var(--tint-jade)" };
  if (r.kind === "scan") return { key: "scan", title: "Tanita scan", icon: "scan", fg: "#5b5f97", bg: "var(--scan-bg)" };
  if (sig?.checkIn?.feel === "sick") return { key: "sick", title: "Sick check-in", icon: "sick", fg: "var(--ember-text)", bg: "var(--tint-ember)" };
  if (sig?.checkIn?.pains?.length) return { key: "pain", title: `Check-in · ${sig.checkIn.pains.join(", ").toLowerCase()} flagged`, icon: "sun", fg: "var(--ember-text)", bg: "var(--tint-ember)" };
  if (!r.source_id) return { key: "check", title: "Check-in", icon: "sun", fg: "var(--kingfisher-text)", bg: "var(--tint-blue)" };
  return { key: "weigh", title: "Weigh-in", icon: "scale", fg: "var(--kingfisher-text)", bg: "var(--tint-blue)" };
}

const ICON: Record<string, React.ReactNode> = {
  lift: <IconKettlebell size={20} />, scale: <IconScale size={20} />, sun: <IconSun size={20} />, scan: <IconCamera size={20} />,
  sick: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M10 13.5V5a2 2 0 1 1 4 0v8.5a4 4 0 1 1-4 0z" /><path d="M12 9v6" /></svg>,
};

function ReadGroup({ label, rows, time, punchOf, units }: { label: string; rows: Folded[]; time: (iso: string) => string; punchOf: (r: ReadRow) => string; units: "metric" | "imperial" }) {
  return (
    <div>
      <p className="lab" style={{ marginBottom: 2 }}>{label}</p>
      <div className="prows">
        {rows.map(({ r, n }) => {
          const k = readKind(r);
          const lifts = (r.signals?.lifts ?? []) as LiftSignal[];
          const ch = r.kind === "session" ? lifts.map((l) => liftChange(l, units)).filter(Boolean) : [];
          const ups = ch.filter((c) => c!.tone === "up").length, downs = ch.length - ups;
          const sub = r.kind === "session"
            ? (ch.length ? [ups ? `${ups} up` : null, downs ? `${downs} back off` : null].filter(Boolean).join(", ") : "Same weights next time")
            : `${writeDates(punchOf(r)).replace(/\.$/, "")}${n > 1 ? `, ${n} similar reads` : ""}`;
          return (
            <details key={r.id} className="readrow">
              <summary style={{ alignItems: "center", gap: 12 }}>
                <span aria-hidden="true" style={{ width: 38, height: 38, borderRadius: 11, background: k.bg, color: k.fg, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>{ICON[k.icon]}</span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: "block", fontSize: 17, fontWeight: 700, lineHeight: 1.3, color: "var(--navy)" }}>{k.title}</span>
                  <span style={{ display: "block", fontSize: 16, lineHeight: 1.35, color: "var(--muted)" }}>{sub}</span>
                </span>
                <span className="cap" style={{ fontSize: 15, whiteSpace: "nowrap" }}>{time(r.created_at)}</span>
              </summary>
              <ReadDetail r={r} units={units} />
            </details>
          );
        })}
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
  const line = writeDates((r.weight ?? r.headline).split(/(?<=[.!?])\s/).slice(0, 2).join(" "));
  return <p style={{ marginTop: 10, fontSize: 16, lineHeight: 1.45 }}>{line}</p>;
}
