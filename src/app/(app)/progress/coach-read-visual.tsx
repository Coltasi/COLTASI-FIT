import Link from "next/link";
import { CoachMark } from "@/components/ui";
import { IconChevron } from "@/components/icons";

const GOOD = "#4fc59f", BAD = "#f08a7a", EMPTY = "rgba(255,255,255,.2)";

export type DayVal = { d: string; v: number | null; future: boolean };
export type LiftTile = "up" | "hold" | "down";

/** Progress: the Coach's week as one punchy line and five tiny pictures, then the next move as a button. */
export function CoachReadVisual({ punch, weekOf, weight, lifts, sleep, steps, mood, next }: {
  punch: string; weekOf: string;
  weight: { pts: number[]; label: string; good: boolean | null } | null;
  lifts: LiftTile[];
  sleep: DayVal[]; steps: DayVal[]; mood: DayVal[];
  next: { text: string } | null;
}) {
  const ups = lifts.filter((l) => l === "up").length;
  const sleepVals = sleep.filter((x) => x.v != null).map((x) => x.v as number);
  const stepVals = steps.filter((x) => x.v != null).map((x) => x.v as number);
  const moodVals = mood.filter((x) => x.v != null).map((x) => x.v as number);
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  const aSleep = avg(sleepVals), aSteps = avg(stepVals), aMood = avg(moodVals);

  return (
    <section className="feature" aria-label="Coach this week" style={{ padding: 20, gap: 0, borderRadius: 20 }}>
      <p className="eyebrow" style={{ display: "flex", alignItems: "center", gap: 8 }}><CoachMark size={22} />Coach · week of {weekOf}</p>
      <p className="disp" style={{ fontSize: 28, lineHeight: 1.15, fontWeight: 800, marginTop: 8 }}>{punch}</p>

      <div style={{ display: "flex", flexDirection: "column", gap: 14, marginTop: 20 }}>
        <Line label="Weight" value={weight?.label ?? "–"} tone={weight?.good}>
          {weight && weight.pts.length > 1 ? <Spark pts={weight.pts} color={weight.good == null ? "#fff" : weight.good ? GOOD : BAD} /> : <Muted>Weigh in to see the trend</Muted>}
        </Line>
        <Line label="Lifts" value={lifts.length ? `${ups} up` : "–"} tone={lifts.length ? ups > 0 : null}>
          {lifts.length ? (
            <span style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
              {lifts.slice(0, 8).map((l, i) => (
                <span key={i} aria-hidden style={{ width: 24, height: 24, borderRadius: 7, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 800, fontSize: 15,
                  background: l === "up" ? GOOD : l === "down" ? BAD : EMPTY, color: l === "hold" ? "#fff" : "var(--navy)" }}>{l === "up" ? "↑" : l === "down" ? "↓" : "="}</span>
              ))}
            </span>
          ) : <Muted>After your next workout</Muted>}
        </Line>
        <Line label="Sleep" value={aSleep != null ? `${aSleep.toFixed(1)} h` : "–"} tone={aSleep == null ? null : aSleep >= 7}>
          {aSleep != null ? <Gauge value={aSleep} max={9} target={7} good={aSleep >= 7} /> : <Muted>Log your sleep</Muted>}
        </Line>
        <Line label="Steps" value={aSteps != null ? `${(aSteps / 1000).toFixed(1)}k` : "–"} tone={aSteps == null ? null : aSteps >= 10000}>
          {stepVals.length ? <span style={{ fontSize: 16, fontWeight: 600 }}>{stepVals.filter((v) => v >= 10000).length} of {stepVals.length} days at 10k+</span> : <Muted>Log your steps</Muted>}
        </Line>
        <Line label="Mood" value={aMood != null ? aMood.toFixed(1) : "–"} tone={aMood == null ? null : aMood >= 6}>
          <span style={{ display: "flex", gap: 7, alignItems: "center", height: 30 }} aria-hidden>
            {mood.map((x) => (
              <span key={x.d} style={{ width: 13, height: 13, borderRadius: "50%", background: x.v == null ? "transparent" : x.v >= 6 ? GOOD : BAD, boxShadow: x.v == null ? "inset 0 0 0 1.5px rgba(255,255,255,.3)" : "none" }} />
            ))}
          </span>
        </Line>
      </div>

      {next ? (
        <Link prefetch={false} href="/coach" className="btn" style={{ marginTop: 20, justifyContent: "space-between", boxShadow: "none" }}>
          <span>Next: {next.text}</span><IconChevron stroke="currentColor" />
        </Link>
      ) : null}
    </section>
  );
}

function Line({ label, value, tone, children }: { label: string; value: string; tone: boolean | null | undefined; children: React.ReactNode }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 12, minHeight: 30 }}>
      <span style={{ width: 64, flexShrink: 0, fontSize: 15, color: "var(--on-navy-muted)", fontWeight: 600 }}>{label}</span>
      <span style={{ flex: 1, minWidth: 0 }}>{children}</span>
      <span className="num" style={{ fontSize: 17, fontWeight: 800, whiteSpace: "nowrap", color: tone == null ? "#fff" : tone ? GOOD : BAD }}>{value}</span>
    </div>
  );
}

const Muted = ({ children }: { children: React.ReactNode }) => <span style={{ fontSize: 15, color: "var(--on-navy-muted)" }}>{children}</span>;

/** Average against a target: one bar, with a white tick where the target sits. */
function Gauge({ value, max, target, good }: { value: number; max: number; target: number; good: boolean }) {
  return (
    <span style={{ display: "block", maxWidth: 160 }} aria-hidden>
      <span style={{ position: "relative", display: "block", height: 10, borderRadius: 6, background: EMPTY }}>
        <span style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: `${Math.min(100, (value / max) * 100)}%`, borderRadius: 6, background: good ? GOOD : BAD }} />
        <span style={{ position: "absolute", left: `${(target / max) * 100}%`, top: -4, bottom: -4, width: 2, background: "#fff" }} />
      </span>
      <span style={{ display: "block", fontSize: 15, color: "var(--on-navy-muted)", marginTop: 4 }}>target {target} h</span>
    </span>
  );
}

function Spark({ pts, color }: { pts: number[]; color: string }) {
  const W = 120, H = 28, min = Math.min(...pts), max = Math.max(...pts), span = max - min || 1;
  const xy = pts.map((v, i) => [3 + (i * (W - 6)) / (pts.length - 1), 3 + ((max - v) / span) * (H - 6)]);
  const last = xy[xy.length - 1];
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden>
      <polyline points={xy.map((p) => p.join(",")).join(" ")} fill="none" stroke={color} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={last[0]} cy={last[1]} r={3.5} fill={color} />
    </svg>
  );
}
