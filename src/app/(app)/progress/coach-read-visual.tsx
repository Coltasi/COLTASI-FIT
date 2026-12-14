import Link from "next/link";
import { CoachMark } from "@/components/ui";
import { IconChevron } from "@/components/icons";
import { unit, w, type Units } from "@/lib/units";

const GOOD = "#4fc59f", BAD = "#f08a7a", STEP_UP = "var(--lagoon)", STEP_DOWN = "var(--ember)", EMPTY = "rgba(255,255,255,.2)";

export type DayVal = { d: string; v: number | null; future: boolean };
export type LiftTile = "up" | "hold" | "down";

export type RowHref = "/progress/body" | "/progress/lifting" | "/train/history" | "/progress/habits" | "/progress/habits?tab=sleep" | "/progress/habits?tab=steps" | "/mind" | "/food?view=week" | "/food#plate";

/** Progress: the Coach's week as one punchy line, then one tappable row per area (picture + number), then the next move. */
export function CoachReadVisual({ punch, body, units, lifts, liftNote, workouts, sleep, steps, mood, food, next }: {
  punch: string;
  /** Latest weigh-in and its change over about a week (the headline); muscle change since the last scan in words. */
  body: { weightKg: number | null; weightChangeKg: number | null; weightDays: number | null; fat: number | null; fatDown: boolean | null; muscle: "up" | "holding" | "down" | null } | null;
  units: Units;
  lifts: LiftTile[];
  /** What to do about lifts next time, in words. */
  liftNote: string | null;
  workouts: { done: number; good: boolean };
  sleep: DayVal[]; steps: DayVal[]; mood: DayVal[];
  /** Per finished day this week: protein hit or not (null = not a full day). Avg kcal against the target. */
  food: { protein: (boolean | null)[]; avgKcal: number | null; targetKcal: number | null; note?: string | null };
  next: { text: string } | null;
}) {
  const ups = lifts.filter((l) => l === "up").length, downs = lifts.filter((l) => l === "down").length;
  const sleepVals = sleep.filter((x) => x.v != null).map((x) => x.v as number);
  const moodVals = mood.filter((x) => x.v != null).map((x) => x.v as number);
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  const stepVals = steps.filter((x) => x.v != null).map((x) => x.v as number);
  const aSleep = avg(sleepVals), aMood = avg(moodVals), aSteps = avg(stepVals);
  const stepTop = Math.max(10000, ...stepVals);
  // Calories are good inside 85–105% of the target: well under costs muscle, over stalls the cut.
  const kcalGood = food.avgKcal != null && food.targetKcal ? food.avgKcal >= food.targetKcal * 0.85 && food.avgKcal <= food.targetKcal * 1.05 : null;

  return (
    <section className="feature clines" aria-label="Coach this week" style={{ padding: 20, gap: 0, borderRadius: 20 }}>
      <p className="eyebrow" style={{ display: "flex", alignItems: "center", gap: 8 }}><CoachMark size={22} />Coach · last 7 days</p>
      <p className="disp" style={{ fontSize: 28, lineHeight: 1.15, fontWeight: 800, marginTop: 8, marginBottom: 12 }}>{punch}</p>

      <Line href="/progress/lifting" label="Lifts" note={liftNote} value={lifts.length ? (ups ? `↑ ${ups}` : "=") : "–"} tone={ups > 0 ? true : null}>
        {lifts.length ? (
          <span style={{ display: "flex", gap: 5, alignItems: "center", flexWrap: "wrap" }} aria-label={`${ups} heavier, ${downs} to reset`}>
            {lifts.map((l, i) => <span key={i} style={{ width: 12, height: 12, flexShrink: 0, borderRadius: "50%", background: l === "up" ? GOOD : l === "down" ? BAD : EMPTY }} />)}
          </span>
        ) : <Muted>After your next workout</Muted>}
      </Line>
      <Line href="/train/history" label="Workouts" value={String(workouts.done)} tone={workouts.good}>
        <span style={{ display: "flex", gap: 5, flexWrap: "wrap" }} aria-hidden>
          {Array.from({ length: workouts.done }, (_, i) => <span key={i} style={{ width: 16, height: 16, flexShrink: 0, borderRadius: 5, background: GOOD }} />)}
        </span>
      </Line>
      <Line href="/progress/habits?tab=sleep" label="Sleep" value={aSleep != null ? `${aSleep.toFixed(1)} h` : "–"} tone={aSleep == null ? null : aSleep >= 7}>
        {aSleep != null ? <Gauge value={aSleep} max={9} target={7} good={aSleep >= 7} /> : <Muted>Log your sleep</Muted>}
      </Line>
      <Line href={food.note ? "/food#plate" : "/food?view=week"} label="Food" note={food.note} value={food.avgKcal != null ? `${(Math.round(food.avgKcal / 100) / 10).toFixed(1)}k kcal` : "–"} tone={kcalGood}>
        {food.protein.some((x) => x != null) ? (
          <span style={{ display: "flex", gap: 5, alignItems: "center" }} aria-label={`Protein hit on ${food.protein.filter((x) => x).length} of ${food.protein.filter((x) => x != null).length} days`}>
            {food.protein.map((x, i) => (
              <span key={i} style={{ width: 12, height: 12, flexShrink: 0, borderRadius: "50%", background: x == null ? "transparent" : x ? GOOD : BAD, boxShadow: x == null ? "inset 0 0 0 1.5px rgba(255,255,255,.3)" : "none" }} />
            ))}
          </span>
        ) : <Muted>Log full days</Muted>}
      </Line>
      <Line href="/progress/habits?tab=steps" label="Steps" value={aSteps != null ? `${(Math.round(aSteps / 100) / 10).toFixed(1)}k` : "–"} tone={aSteps == null ? null : aSteps >= 10000} colors={[STEP_UP, STEP_DOWN]}>
        {stepVals.length ? (
          <span style={{ display: "flex", gap: 4, alignItems: "flex-end", height: 24, paddingRight: 6 }} aria-hidden>
            {steps.map((x) => (
              <span key={x.d} style={{ width: 10, flexShrink: 0, borderRadius: 3, height: x.v == null ? 4 : `${Math.max(18, (x.v / stepTop) * 100)}%`, background: x.v == null ? EMPTY : x.v >= 10000 ? STEP_UP : STEP_DOWN }} />
            ))}
          </span>
        ) : <Muted>Log your steps</Muted>}
      </Line>
      <Line href="/mind" label="Mood" value={aMood != null ? (aMood / 2).toFixed(1) : "–"} tone={aMood == null ? null : aMood >= 6}>
        <span style={{ display: "flex", gap: 5, alignItems: "center" }} aria-hidden>
          {mood.map((x) => (
            <span key={x.d} style={{ width: 12, height: 12, flexShrink: 0, borderRadius: "50%", background: x.v == null ? "transparent" : x.v >= 6 ? GOOD : BAD, boxShadow: x.v == null ? "inset 0 0 0 1.5px rgba(255,255,255,.3)" : "none" }} />
          ))}
        </span>
      </Line>
      <Line href="/progress/body" label="Body" value={body?.weightKg != null ? `${w(body.weightKg, units)} ${unit(units)}` : "–"}
        tone={body?.weightChangeKg == null || body.weightChangeKg === 0 ? null : body.weightChangeKg < 0}
        note={[
          body?.weightChangeKg == null ? null
            : body.weightChangeKg === 0 ? `No change in ${body.weightDays} days`
            : `${body.weightChangeKg < 0 ? "Down" : "Up"} ${w(Math.abs(body.weightChangeKg), units)} ${unit(units)} in ${body.weightDays} days`,
          body?.muscle ? (body.muscle === "up" ? "muscle up" : body.muscle === "down" ? "muscle down" : "muscle holding") : null,
        ].filter(Boolean).join(" · ").replace(/^./, (c) => c.toUpperCase()) || null}>
        {body?.weightKg == null ? <Muted>Log a weigh-in</Muted> : null}
      </Line>

      {next ? (
        <Link prefetch={false} href="/coach" className="btn" style={{ marginTop: 18, justifyContent: "space-between", boxShadow: "none", height: "auto", minHeight: 54, padding: "14px 16px", textAlign: "left", lineHeight: 1.3 }}>
          <span>Next: {next.text.replace(/ (kg|lb)\b/g, "\u00a0$1")}</span><IconChevron stroke="currentColor" />
        </Link>
      ) : null}
    </section>
  );
}

function Line({ href, label, value, tone, colors = [GOOD, BAD], note, children }: { href: RowHref; label: string; value: string; tone: boolean | null | undefined; colors?: [string, string]; note?: string | null; children: React.ReactNode }) {
  return (
    <Link prefetch={false} href={href as never} className="cline">
      <span className="cl-l">{label}</span>
      <span className="cl-v">{children}</span>
      <span className="num cl-n" style={{ color: tone == null ? "#fff" : tone ? colors[0] : colors[1] }}>{value}</span>
      <IconChevron size={18} stroke="var(--on-navy-muted)" className="cl-c" />
      {/* A note gets its own full-width line, so it never squeezes into the middle column. */}
      {note ? <span style={{ gridColumn: "1 / -1", fontSize: 16, fontWeight: 600, color: "#fff", lineHeight: 1.35 }}>{note}</span> : null}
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
