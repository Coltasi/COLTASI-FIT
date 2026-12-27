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
export function WeekPlan({ done, todo, nextWeek, count, cap, holiday, selectedId, nextId, pickFor }: {
  done: DoneTile[]; todo: Tile[]; nextWeek: Tile[]; count: number; cap: number; holiday: { done: number; target: number } | null; selectedId: string | null; nextId: string | null;
  pickFor: (dayId: string) => string;
}) {
  // A day can appear in both rows (the rotation wraps): mark only its first appearance.
  const seen = { sel: false, next: false };
  const up = (t: Tile, top: string, i: number) => {
    const isSel = !seen.sel && t.id === selectedId; if (isSel) seen.sel = true;
    const isNext = !seen.next && t.id === nextId; if (isNext) seen.next = true;
    return (
      <PickLink pick={pickFor(t.id)} prefetch={false} scroll={false} key={`${t.id}-${top}-${i}`} href={`/train?day=${t.id}`} aria-current={isSel ? "true" : undefined}
        style={{ ...tile, background: isSel || isNext ? "var(--surface)" : tint(t.color), color: "var(--navy)", boxShadow: isSel ? "inset 0 0 0 3px var(--navy)" : isNext ? "inset 0 0 0 2.5px var(--rust)" : "inset 0 0 0 1.5px var(--line-strong)" }}>
        <span style={{ ...small, color: isNext ? "var(--rust)" : "var(--navy)", opacity: isNext ? 1 : 0.8 }}>{isNext ? "Next" : top}</span>
        <span style={label}>{t.label}</span>
      </PickLink>
    );
  };
  const cols = Math.max(holiday ? 1 : cap, done.length + todo.length);

  return (
    <section className="card" style={{ padding: 16, display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 14 }} aria-label="Your week">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
        <h2 className="sec">This week</h2>
        {holiday
          ? <span className={`tag ${holiday.done >= holiday.target ? "jade" : "ember"}`}>{holiday.done} of {holiday.target} holiday</span>
          : <span className={`tag ${count >= cap ? "jade" : "ember"}`}>{count} of {cap} done</span>}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gap: 5 }}>
        {done.map((d) => (
          <Link prefetch={false} key={d.sessionId} href={`/train/session/${d.sessionId}`} style={{ ...tile, background: d.color, color: "#fff" }}>
            <span style={{ ...small, opacity: 0.85 }}>{d.dow}</span>
            <span style={label}>{d.label}</span>
            <IconCheck size={16} />
          </Link>
        ))}
        {todo.map((t, i) => up(t, "To do", i))}
      </div>

      {nextWeek.length ? (
        <>
          <div style={{ height: 1, background: "var(--line-soft)" }} />
          <h2 className="sec">Next week</h2>
          <div style={{ display: "grid", gridTemplateColumns: `repeat(${nextWeek.length}, minmax(0, 1fr))`, gap: 5 }}>
            {nextWeek.map((t, i) => up(t, String(i + 1), i))}
          </div>
        </>
      ) : null}
      <p className="cap">Tap a workout to see its plan below. The order picks up wherever you leave off.</p>
    </section>
  );
}
