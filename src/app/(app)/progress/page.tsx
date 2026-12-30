import Link from "next/link";
import { CoachMark, PageHeader } from "@/components/ui";
import { IconChevron } from "@/components/icons";
import { getContext } from "@/lib/data";
import { getActiveBreak } from "@/lib/breaks";
import { getOnTrack, oneFix, type OnTrack } from "@/lib/on-track";
import { getScore } from "@/lib/score-data";
import { fmtDate } from "@/lib/dates";
import { unit, w, type Units } from "@/lib/units";
import { AskBox } from "../coach/ask-box";
import { HabitTable } from "./habit-table";

/** Progress answers one question first: am I on track? Then the one thing to fix, the goals, and the week behind it. */
export default async function ProgressPage() {
  const { supabase, today, units, profile } = await getContext();
  const [track, score, brk] = await Promise.all([
    getOnTrack(supabase, today, {
      phase: profile.phase, goalPct: profile.goal_body_fat_pct == null ? null : Number(profile.goal_body_fat_pct),
      targetRate: profile.target_rate_kg_week == null ? null : Number(profile.target_rate_kg_week),
    }),
    getScore(supabase, today, { kcal: profile.target_kcal ?? null, protein: profile.protein_g ?? null }),
    getActiveBreak(supabase, today),
  ]);
  const fix = score.now.hasData ? oneFix(score.rows, track?.verdict ?? null, !!brk) : null;

  return (
    <main className="screen" style={{ gap: 26 }}>
      <PageHeader gear title="Progress" />

      {track ? <Hero t={track} /> : (
        <section className="feature">
          <h2 className="cap" style={{ fontWeight: 600 }}>Am I on track?</h2>
          <p style={{ fontSize: 18, fontWeight: 600, lineHeight: 1.4 }}>Set a body fat goal and add a Tanita scan, and the answer shows here.</p>
          <Link prefetch={false} href="/settings/profile" className="btn">Set your goal</Link>
        </section>
      )}

      {fix ? (
        <Link prefetch={false} href="/coach" className="card cream" aria-label={`Coach: ${fix.title}. ${fix.line}`}
          style={{ display: "flex", alignItems: "center", gap: 14, padding: 16, color: "var(--navy)", textDecoration: "none" }}>
          <CoachMark size={34} />
          <span style={{ flex: 1, minWidth: 0 }}>
            <span className="disp" style={{ display: "block", fontSize: 18, lineHeight: 1.3 }}>{fix.title}</span>
            <span style={{ display: "block", fontSize: 16, lineHeight: 1.45, marginTop: 4 }}>{fix.line}</span>
          </span>
          <IconChevron />
        </Link>
      ) : null}

      {track ? <Goals t={track} units={units} /> : null}

      <HabitTable title="Last 7 days" first="Habit" rows={score.rows} right={score.now.hasData ? (
        <Link prefetch={false} href="/score" className="btn2" style={{ height: 48, color: "var(--navy)" }} aria-label={`Week score ${score.now.total} out of 100`}>
          Score <b className="num" style={{ fontSize: 20, fontWeight: 800 }}>{score.now.total}</b><IconChevron size={18} />
        </Link>
      ) : null} />

      <div className="prows">
        <Row href="/progress/body" title="Body and Tanita scans" />
        <Row href="/progress/lifting" title="Strength" />
        <Row href="/progress/coverage" title="Muscle coverage" />
        <Row href="/mind" title="Mind" />
        <Row href="/coach" title="Coach reads" />
      </div>

      <AskBox />
    </main>
  );
}

function Row({ href, title }: { href: string; title: string }) {
  return (
    <Link prefetch={false} href={href as never} className="prow">
      <span className="t" style={{ flex: 1 }}>{title}</span>
      <IconChevron className="chev" />
    </Link>
  );
}

const pctText = (v: number) => `${Math.round(v * 10) / 10}%`;

/** The answer in one word, why in one line, and body fat heading for the goal. */
function Hero({ t }: { t: OnTrack }) {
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
            <span>{fmtDate(first.day)}</span><span style={{ textAlign: "right" }}>{fmtDate(last.day)}</span>
          </div>
        </>
      ) : null}
    </section>
  );
}

function Goals({ t, units }: { t: OnTrack; units: Units }) {
  const u = unit(units);
  const rows = [
    { l: "Body fat", now: pctText(t.now.fatPct), goal: pctText(t.goalPct) },
    ...(t.now.muscleKg != null ? [{ l: "Muscle", now: `${w(t.now.muscleKg, units)} ${u}`, goal: "Keep it" }] : []),
    { l: "Weight", now: `${w(t.now.kg, units)} ${u}`, goal: `About ${w(t.goalKg, units)} ${u}` },
  ];
  const cell = { padding: "15px 0", borderTop: "1px solid var(--line-strong)" } as const;
  const head = { padding: "6px 0", fontSize: 15, fontWeight: 600, color: "var(--muted)" } as const;
  return (
    <section>
      <h2 className="sec">Your goals</h2>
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
