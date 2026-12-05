import Link from "next/link";
import { CoachMark } from "@/components/ui";
import { IconChevron } from "@/components/icons";

const GOOD = "#4fc59f", BAD = "#f08a7a", STEP_UP = "var(--lagoon)", STEP_DOWN = "var(--ember)", EMPTY = "rgba(255,255,255,.2)";

export type DayVal = { d: string; v: number | null; future: boolean };
export type LiftTile = "up" | "hold" | "down";

export type RowHref = "/progress/body" | "/progress/lifting" | "/train/history" | "/progress/habits" | "/progress/habits?tab=sleep" | "/progress/habits?tab=steps" | "/mind" | "/food?view=week";

/** Progress: the Coach's week as one punchy line, then one tappable row per area (picture + number), then the next move. */
export function CoachReadVisual({ punch, weight, lifts, workouts, sleep, steps, mood, food, next }: {
  punch: string;
  weight: { pts: number[]; label: string; good: boolean | null } | null;
  lifts: LiftTile[];
  workouts: { done: number; of: number; good: boolean };
  sleep: DayVal[]; steps: DayVal[]; mood: DayVal[];
  food: { hit: number; of: number } | null;
  next: { text: string } | null;
}) {
  const ups = lifts.filter((l) => l === "up").length, downs = lifts.filter((l) => l === "down").length;
  const sleepVals = sleep.filter((x) => x.v != null).map((x) => x.v as number);
  const moodVals = mood.filter((x) => x.v != null).map((x) => x.v as number);
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  const stepVals = steps.filter((x) => x.v != null).map((x) => x.v as number);
  const aSleep = avg(sleepVals), aMood = avg(moodVals), aSteps = avg(stepVals);
  const stepTop = Math.max(10000, ...stepVals);
  const foodGood = food && food.of ? food.hit >= Math.ceil(food.of * 0.7) : null;

  return (
    <section className="feature clines" aria-label="Coach this week" style={{ padding: 20, gap: 0, borderRadius: 20 }}>
      <p className="eyebrow" style={{ display: "flex", alignItems: "center", gap: 8 }}><CoachMark size={22} />Coach · this week</p>
      <p className="disp" style={{ fontSize: 28, lineHeight: 1.15, fontWeight: 800, marginTop: 8, marginBottom: 12 }}>{punch}</p>

      <Line href="/progress/body" label="Weight" value={weight?.label ?? "–"} tone={weight?.good}>
        {weight && weight.pts.length > 1 ? <Spark pts={weight.pts} color={weight.good == null ? "#fff" : weight.good ? GOOD : BAD} /> : <Muted>Weigh in</Muted>}
      </Line>
      <Line href="/progress/lifting" label="Lifts" value={lifts.length ? (ups ? `↑ ${ups}` : downs ? `↓ ${downs}` : "=") : "–"} tone={lifts.length ? ups > 0 : null}>
        <span style={{ fontSize: 16, fontWeight: 600 }}>{lifts.length ? (ups ? `${ups} going up` : downs ? `${downs} backing off` : "All the same") : <Muted>After your next workout</Muted>}</span>
      </Line>
      <Line href="/train/history" label="Workouts" value={`${workouts.done} of ${workouts.of}`} tone={workouts.good}>
        <span style={{ display: "flex", gap: 5 }} aria-hidden>
          {Array.from({ length: workouts.of }, (_, i) => <span key={i} style={{ width: 16, height: 16, flexShrink: 0, borderRadius: 5, background: i < workouts.done ? GOOD : EMPTY }} />)}
        </span>
      </Line>
      <Line href="/progress/habits?tab=sleep" label="Sleep" value={aSleep != null ? `${aSleep.toFixed(1)} h` : "–"} tone={aSleep == null ? null : aSleep >= 7}>
        {aSleep != null ? <Gauge value={aSleep} max={9} target={7} good={aSleep >= 7} /> : <Muted>Log your sleep</Muted>}
      </Line>
      <Line href="/progress/habits?tab=steps" label="Steps" value={aSteps != null ? `${(Math.round(aSteps / 100) / 10).toFixed(1)}k` : "–"} tone={aSteps == null ? null : aSteps >= 10000} colors={[STEP_UP, STEP_DOWN]}>
        {stepVals.length ? (
          <span style={{ display: "flex", gap: 5, alignItems: "flex-end", height: 24 }} aria-hidden>
            {steps.map((x) => (
              <span key={x.d} style={{ width: 12, flexShrink: 0, borderRadius: 3, height: x.v == null ? 4 : `${Math.max(18, (x.v / stepTop) * 100)}%`, background: x.v == null ? EMPTY : x.v >= 10000 ? STEP_UP : STEP_DOWN }} />
            ))}
          </span>
        ) : <Muted>Log your steps</Muted>}
      </Line>
      <Line href="/mind" label="Mood" value={aMood != null ? aMood.toFixed(1) : "–"} tone={aMood == null ? null : aMood >= 6}>
        <span style={{ display: "flex", gap: 5, alignItems: "center" }} aria-hidden>
          {mood.map((x) => (
            <span key={x.d} style={{ width: 12, height: 12, flexShrink: 0, borderRadius: "50%", background: x.v == null ? "transparent" : x.v >= 6 ? GOOD : BAD, boxShadow: x.v == null ? "inset 0 0 0 1.5px rgba(255,255,255,.3)" : "none" }} />
          ))}
        </span>
      </Line>
      <Line href="/food?view=week" label="Food" value={foodGood == null ? "–" : foodGood ? "✓" : "✗"} tone={foodGood}>
        <span style={{ fontSize: 16, fontWeight: 600 }}>{food && food.of ? `${food.hit} of ${food.of} days` : <Muted>Log full days</Muted>}</span>
      </Line>

      {next ? (
        <Link prefetch={false} href="/coach" className="btn" style={{ marginTop: 18, justifyContent: "space-between", boxShadow: "none", height: "auto", minHeight: 54, padding: "14px 16px", textAlign: "left", lineHeight: 1.3 }}>
          <span>Next: {next.text}</span><IconChevron stroke="currentColor" />
        </Link>
      ) : null}
    </section>
  );
}

function Line({ href, label, value, tone, colors = [GOOD, BAD], children }: { href: RowHref; label: string; value: string; tone: boolean | null | undefined; colors?: [string, string]; children: React.ReactNode }) {
  return (
    <Link prefetch={false} href={href as never} className="cline">
      <span className="cl-l">{label}</span>
      <span className="cl-v">{children}</span>
      <span className="num cl-n" style={{ color: tone == null ? "#fff" : tone ? colors[0] : colors[1] }}>{value}</span>
      <IconChevron size={18} stroke="var(--on-navy-muted)" className="cl-c" />
    </Link>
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
    </span>
  );
}

function Spark({ pts, color }: { pts: number[]; color: string }) {
  const W = 120, H = 28, min = Math.min(...pts), max = Math.max(...pts), span = max - min || 1;
  const xy = pts.map((v, i) => [3 + (i * (W - 6)) / (pts.length - 1), 3 + ((max - v) / span) * (H - 6)]);
  const last = xy[xy.length - 1];
  return (
    <svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" style={{ display: "block", maxWidth: W, overflow: "visible" }} aria-hidden>
      <polyline points={xy.map((p) => p.join(",")).join(" ")} fill="none" stroke={color} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      <circle cx={last[0]} cy={last[1]} r={3.5} fill={color} />
    </svg>
  );
}
