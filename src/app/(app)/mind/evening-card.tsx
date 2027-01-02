import type { ReactNode } from "react";
import { eveningDone, type EveningRow } from "@/lib/mind";
import { habitsLeft } from "@/lib/habits";
import type { Habit } from "./habits/habits-section";

/** The evening check-in on Mind: where it stands and what the Coach said. Answering happens on its own screen. */
export function EveningSummary({ day, rows, habits, action }: { day: string; rows: EveningRow[]; habits: Habit[]; action: (label: string, done: boolean) => ReactNode }) {
  const row = rows.find((e) => e.day === day) ?? null;
  const answered = eveningDone(row), left = habitsLeft(habits, day), done = answered && !left;
  return (
    <section id="evening" className="card" style={{ padding: 16, display: "grid", gap: 14, scrollMarginTop: 16 }} aria-label="Evening check-in">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
        <p className="sec">Evening check-in</p>
        {done ? <span className="tag jade">Done</span> : null}
      </div>
      {row?.coach_note ? (
        <div>
          <p style={{ fontSize: 14, fontWeight: 800, letterSpacing: ".06em", color: "var(--ember-text)" }}>COACH</p>
          <p style={{ fontSize: 17, lineHeight: 1.45, marginTop: 2 }}>{row.coach_note}</p>
        </div>
      ) : !answered ? <p className="cap">Four questions{habits.length ? " and your habits" : ""}, best done in the evening.</p> : null}
      {action(done ? "Change tonight's answers" : answered ? `${left} habit${left === 1 ? "" : "s"} left` : "Start", done)}
    </section>
  );
}
