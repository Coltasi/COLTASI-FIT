import Link from "next/link";
import { PickLink } from "./pick-link";
import { IconCheck } from "@/components/icons";
import { tint } from "@/lib/day-colors";

export type Tile = { id: string; label: string; color: string };
export type DoneTile = Tile & { sessionId: string; dow: string };

const tile = { borderRadius: 14, minHeight: 72, padding: "8px 0", overflow: "hidden" as const, display: "flex", flexDirection: "column" as const, alignItems: "center", justifyContent: "center", gap: 2, minWidth: 0, textAlign: "center" as const };
const label = { fontSize: 14, fontWeight: 800, lineHeight: 1.15, letterSpacing: "-0.01em", whiteSpace: "nowrap" as const };
const small = { fontSize: 14, fontWeight: 700 };

/**
 * Train: the week at a glance. Done workouts are solid in their colour; upcoming ones are tinted.
 * Tapping an upcoming tile selects it: the workout card, plan and Start button below all switch to it
 * (same page, scroll position kept). The next one in the rotation is marked "Next"; the selected one has a ring.
 */
export function WeekPlan({ done, todo, count, cap, holiday, selectedId, nextId, pickFor }: {
  done: DoneTile[]; todo: Tile[]; count: number; cap: number; holiday: { done: number; target: number } | null; selectedId: string | null; nextId: string | null;
  pickFor: (dayId: string) => string;
}) {
  // A workout can appear twice (holiday A and B alternate): mark only its first appearance.
  const seen = { sel: false, next: false };
  const up = (t: Tile, i: number) => {
    const isSel = !seen.sel && t.id === selectedId; if (isSel) seen.sel = true;
    const isNext = !seen.next && t.id === nextId; if (isNext) seen.next = true;
    return (
      <PickLink pick={pickFor(t.id)} prefetch={false} scroll={false} key={`${t.id}-${i}`} href={`/train?day=${t.id}`} aria-current={isSel ? "true" : undefined}
        style={{ ...tile, background: isSel || isNext ? "var(--surface)" : tint(t.color), color: "var(--navy)", boxShadow: isSel ? "inset 0 0 0 3px var(--navy)" : isNext ? "inset 0 0 0 2.5px var(--rust)" : "inset 0 0 0 1.5px var(--line-strong)" }}>
        <span style={{ ...small, color: isNext ? "var(--ember-text)" : "var(--navy)", opacity: isNext ? 1 : 0.8 }}>{isNext ? "Next" : "To do"}</span>
        <span style={label}>{t.label}</span>
      </PickLink>
    );
  };
  const goal = holiday ?? { done: count, target: cap };
  // A normal week always shows its full row of slots; a break week is only as wide as its workouts.
  const cols = Math.max(holiday ? 1 : cap, done.length + todo.length);

  return (
    <section className="card" style={{ padding: 16, display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 14 }} aria-label="Your week">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
        <h2 className="sec">This week</h2>
        <span className={`tag ${goal.done >= goal.target || (!holiday && goal.done > 0) ? "jade" : "ember"}`}>{holiday ? `${goal.done} of ${goal.target} holiday` : `${goal.done} done`}</span>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gap: 5 }}>
        {done.map((d) => (
          <Link prefetch={false} key={d.sessionId} href={`/train/session/${d.sessionId}`} style={{ ...tile, background: d.color, color: "#fff" }}>
            <span style={{ ...small, opacity: 0.85 }}>{d.dow}</span>
            <span style={label}>{d.label}</span>
            <IconCheck size={16} />
          </Link>
        ))}
        {todo.map(up)}
      </div>

      <p className="cap">Tap a workout to see its plan below. The order picks up wherever you leave off.</p>
    </section>
  );
}
