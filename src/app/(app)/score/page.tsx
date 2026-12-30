import { BackHeader } from "@/components/ui";
import { getContext } from "@/lib/data";
import { fmtDate, fmtTick } from "@/lib/dates";
import { changeLine, ON_TRACK } from "@/lib/score";
import { getScore } from "@/lib/score-data";

const tone = (good: boolean) => (good ? "var(--good-text)" : "var(--bad-text)");

export default async function ScorePage() {
  const { supabase, today, profile } = await getContext();
  const { now, change, weeks } = await getScore(supabase, today, { kcal: profile.target_kcal ?? null, protein: profile.protein_g ?? null });

  const low = Math.min(75, ...weeks.map((w) => w.total - 5));
  const x = (i: number) => (weeks.length === 1 ? 170 : 42 + (i * 256) / (weeks.length - 1));
  const y = (v: number) => 30 + ((100 - v) / (100 - low)) * 100;

  return (
    <main className="screen">
      <BackHeader href="/progress" label="Progress" title="Weekly score" />

      <section className="card" style={{ padding: "16px", display: "flex", alignItems: "center", gap: 16 }}>
        <span className="disp" style={{ fontSize: 56, lineHeight: 1, color: tone(now.total >= ON_TRACK) }}>{now.total}</span>
        <span>
          <span style={{ display: "block", fontSize: 17, fontWeight: 600 }}>Last 7 days</span>
          <span style={{ display: "block", fontSize: 15, color: change == null ? "var(--muted)" : tone(change >= 0) }}>{changeLine(change)}</span>
        </span>
      </section>

      {weeks.length ? (
        <section className="card" style={{ padding: "14px 8px" }}>
          <p className="lab" style={{ padding: "0 8px 6px" }}>Full weeks, by start date</p>
          <svg viewBox="0 0 340 170" width="100%" role="img" aria-label={`Weekly scores: ${weeks.map((w) => `${fmtDate(w.from)}, ${w.total}`).join("; ")}`} style={{ display: "block" }}>
            <line x1="12" x2="328" y1={y(ON_TRACK)} y2={y(ON_TRACK)} stroke="var(--line-strong)" strokeDasharray="5 5" />
            <polyline points={weeks.map((w, i) => `${x(i)},${y(w.total)}`).join(" ")} fill="none" stroke="var(--navy)" strokeWidth="3" strokeLinejoin="round" />
            {weeks.map((w, i) => (
              <g key={w.from} textAnchor="middle">
                <circle cx={x(i)} cy={y(w.total)} r="6" fill={tone(w.total >= ON_TRACK)} />
                <text x={x(i)} y={y(w.total) - 13} fontSize="17" fontWeight="700" fill={tone(w.total >= ON_TRACK)}>{w.total}</text>
                <text x={x(i)} y="162" fontSize="15" fill="var(--muted)">{fmtTick(w.from)}</text>
              </g>
            ))}
          </svg>
          <p className="cap" style={{ padding: "6px 8px 0" }}>The dashed line is on track: {ON_TRACK}.</p>
        </section>
      ) : null}

      <section className="card" style={{ padding: "8px 16px" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 16, tableLayout: "fixed" }}>
          <thead>
            <tr className="cap" style={{ textAlign: "left" }}>
              <th style={{ width: "42%", fontWeight: 600, padding: "10px 0" }}>Area</th>
              <th style={{ fontWeight: 600 }}>You</th>
              <th style={{ width: "26%", fontWeight: 600, textAlign: "right" }}>Points</th>
            </tr>
          </thead>
          <tbody>
            {now.parts.map((p) => (
              <tr key={p.label} style={{ borderTop: "1px solid var(--line-soft)" }}>
                <td style={{ padding: "12px 0" }}>{p.label}</td>
                <td>{p.value}</td>
                <td style={{ textAlign: "right", fontWeight: 700, color: tone(p.points >= p.max * 0.8) }}>{Math.round(p.points)} / {p.max}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </main>
  );
}
