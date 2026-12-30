import Link from "next/link";
import { PageHeader } from "@/components/ui";
import { IconChevron, IconCoach, IconKettlebell, IconScale, IconSmile } from "@/components/icons";
import { getContext } from "@/lib/data";
import type { Focus, OnTrack } from "@/lib/on-track";
import { getCoachCall } from "@/lib/on-track-data";
import { fmtDate, fmtTick } from "@/lib/dates";
import { unit, w, type Units } from "@/lib/units";
import { AskBox } from "../coach/ask-box";
import { HabitTable } from "./habit-table";

/** Progress answers one question first: am I on track? Then what to do now, and the week behind it. Body fat lives in the answer, so it isn't repeated below. */
export default async function ProgressPage() {
  const { supabase, today, units, profile } = await getContext();
  const { track, rows, score, focus } = await getCoachCall(supabase, today, profile);

  return (
    <main className="screen" style={{ gap: 26 }}>
      <PageHeader gear title="Progress" />

      {track ? <Hero t={track} focus={focus} /> : (
        <section className="feature">
          <h2 className="cap" style={{ fontWeight: 600 }}>Am I on track?</h2>
          <p style={{ fontSize: 18, fontWeight: 600, lineHeight: 1.4 }}>Set a body fat goal and add a Tanita scan, and the answer shows here.</p>
          <Link prefetch={false} href="/settings/profile" className="btn">Set your goal</Link>
        </section>
      )}

      {track ? <Goals t={track} units={units} /> : null}

      <HabitTable title="Last 7 days" first="Habit" rows={rows} right={score.hasData ? (
        <Link prefetch={false} href="/score" className="btn2" style={{ height: 48, color: "var(--navy)" }} aria-label={`Week score ${score.total} out of 100`}>
          Score <b className="num" style={{ fontSize: 20, fontWeight: 800 }}>{score.total}</b><IconChevron size={18} />
        </Link>
      ) : null} />

      <section>
        <h2 className="sec" style={{ marginBottom: 10 }}>Look closer</h2>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10 }}>
          <Tile href="/progress/body" title="Body" sub="Weight, fat and Tanita scans" color="var(--kingfisher)" icon={<IconScale size={24} />} />
          <Tile href="/progress/lifting" title="Strength" sub="Best weight on every lift" color="var(--rust)" icon={<IconKettlebell size={24} />} />
          <Tile href="/progress/coverage" title="Muscles" sub="What you've trained this week" color="var(--jade)" icon={<IconBody />} />
          <Tile href="/mind" title="Mind" sub="Mood, habits and evenings" color="#6b63a8" icon={<IconSmile size={24} />} />
          <Tile wide href="/coach" title="Coach messages" sub="What the Coach has told you so far" color="var(--navy-fill)" icon={<IconCoach size={24} />} />
        </div>
      </section>

      <AskBox />
    </main>
  );
}

/** A way in to a detail page: its own colour and icon, so you can find it without reading. */
function Tile({ href, title, sub, color, icon, wide }: { href: string; title: string; sub: string; color: string; icon: React.ReactNode; wide?: boolean }) {
  return (
    <Link prefetch={false} href={href as never} className={`logtile${wide ? " wide" : ""}`} style={{ "--c": color } as React.CSSProperties}>
      <span className="logtile-ic" aria-hidden>{icon}</span>
      <span style={{ display: "grid", gap: 2 }}>
        <span className="logtile-t">{title}</span>
        <span className="logtile-s">{sub}</span>
      </span>
    </Link>
  );
}

function IconBody() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="4.5" r="2.2" /><path d="M5 10.5c2-1.6 4.4-2 7-2s5 .4 7 2M8.5 9v6.5L9 21M15.5 9v6.5L15 21M9 15.5h6" />
    </svg>
  );
}

const pctText = (v: number) => `${Math.round(v * 10) / 10}%`;

/** The answer in one word, why in one line, and body fat heading for the goal. */
function Hero({ t, focus }: { t: OnTrack; focus: Focus | null }) {
  const { verdict: v, points: p, goalPct } = t;
  const first = p[0], last = p[p.length - 1];
  const W = 310, top = 26, bottom = 134;
  const hi = Math.max(...p.map((x) => x.fatPct)), lo = Math.min(goalPct, ...p.map((x) => x.fatPct));
  const t0 = Date.parse(first.day), span = Date.parse(last.day) - t0 || 1;
  const x = (d: string) => 8 + ((Date.parse(d) - t0) / span) * 250;
  const y = (val: number) => top + ((hi - val) / (hi - lo || 1)) * (bottom - top);
  const color = v.good == null ? "#fff" : v.good ? "#6fdcb4" : "#ffb3a6";
  // The latest number sits under its dot, or above it when the line is already close to the goal.
  const nowY = y(last.fatPct) + 34 > y(goalPct) - 6 ? y(last.fatPct) - 16 : y(last.fatPct) + 34;
  return (
    <section className="feature" aria-label="Am I on track?" style={{ gap: 8 }}>
      <h2 style={{ fontSize: 16, fontWeight: 600, color: "var(--on-navy-muted)" }}>Am I on track?</h2>
      <p className="disp" style={{ fontSize: 40, lineHeight: 1.1, color }}>{v.title}</p>
      <p style={{ fontSize: 18, lineHeight: 1.4, fontWeight: 600 }}>{v.line}</p>
      {p.length >= 2 ? (
        <>
          <svg role="img" viewBox={`0 0 ${W} 164`} style={{ width: "100%", height: "auto", marginTop: 12, display: "block" }}
            aria-label={`Body fat went from ${pctText(first.fatPct)} on ${fmtDate(first.day)} to ${pctText(last.fatPct)} on ${fmtDate(last.day)}. The goal is ${pctText(goalPct)}.`}>
            <line x1="0" x2={W} y1={y(goalPct)} y2={y(goalPct)} stroke="#f2b89c" strokeWidth="2" strokeDasharray="6 6" />
            <text x={W} y={y(goalPct) + 22} textAnchor="end" fontSize="16" fontWeight="700" fill="#f2b89c">Goal {pctText(goalPct)}</text>
            <polyline fill="none" stroke="#5cc0d8" strokeWidth="3.5" strokeLinejoin="round" strokeLinecap="round" points={p.map((s) => `${x(s.day)},${y(s.fatPct)}`).join(" ")} />
            <circle cx={x(first.day)} cy={y(first.fatPct)} r="5" fill="#5cc0d8" />
            <text x={x(first.day)} y={y(first.fatPct) - 12} fontSize="16" fontWeight="600" fill="#c3cfe0">{pctText(first.fatPct)}</text>
            <circle cx={x(last.day)} cy={y(last.fatPct)} r="8" fill="#fff" stroke="#5cc0d8" strokeWidth="4" />
            <text className="num" x={W} y={nowY} textAnchor="end" fontSize="22" fill="#fff">{pctText(last.fatPct)}</text>
          </svg>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 12, fontSize: 15, color: "var(--on-navy-muted)" }}>
            <span>{fmtTick(first.day)}</span><span style={{ textAlign: "right" }}>{fmtTick(last.day)}</span>
          </div>
        </>
      ) : null}
      {focus ? (
        <div style={{ borderTop: "1px solid var(--navy-2)", marginTop: 10, paddingTop: 14 }}>
          <h3 style={{ fontSize: 16, fontWeight: 600, color: "var(--on-navy-muted)" }}>What to do now</h3>
          <p style={{ fontSize: 18, lineHeight: 1.4, fontWeight: 700, marginTop: 2 }}>{focus.title}</p>
          <p style={{ fontSize: 16, lineHeight: 1.45, marginTop: 2 }}>{focus.line}</p>
        </div>
      ) : null}
    </section>
  );
}

function Goals({ t, units }: { t: OnTrack; units: Units }) {
  const u = unit(units);
  const rows = [
    ...(t.now.muscleKg != null ? [{ l: "Muscle", now: `${w(t.now.muscleKg, units)} ${u}`, goal: "Keep it" }] : []),
    { l: "Weight", now: `${w(t.now.kg, units)} ${u}`, goal: `About ${w(t.goalKg, units)} ${u}` },
  ];
  const cell = { padding: "15px 0", borderTop: "1px solid var(--line-strong)" } as const;
  const head = { padding: "6px 0", fontSize: 15, fontWeight: 600, color: "var(--muted)" } as const;
  return (
    <section>
      <h2 className="sec">Muscle and weight</h2>
      <table style={{ width: "100%", borderCollapse: "collapse", tableLayout: "fixed", fontSize: 17, marginTop: 6 }}>
        <thead><tr>
          <th scope="col" style={{ ...head, width: "28%", textAlign: "left" }}>Measure</th>
          <th scope="col" style={{ ...head, width: "28%", textAlign: "right" }}>Now</th>
          <th scope="col" style={{ ...head, textAlign: "right" }}>Goal</th>
        </tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.l}>
              <th scope="row" style={{ ...cell, textAlign: "left", fontWeight: 600, ...(i ? {} : { borderTop: 0 }) }}>{r.l}</th>
              <td className="num" style={{ ...cell, textAlign: "right", fontWeight: 800, ...(i ? {} : { borderTop: 0 }) }}>{r.now}</td>
              <td style={{ ...cell, textAlign: "right", ...(i ? {} : { borderTop: 0 }) }}>{r.goal}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
