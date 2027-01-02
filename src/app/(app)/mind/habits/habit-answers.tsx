"use client";

import { useState, useTransition } from "react";
import { askable, habitsLeft } from "@/lib/habits";
import { logHabit } from "./actions";
import type { Habit } from "./habits-section";

/** One day's habit answers, updated as you tap. */
export function useHabitAnswers(habits: Habit[], day: string) {
  const [local, setLocal] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);
  const [, start] = useTransition();
  const rows = habits.filter(askable).map((h) => (h.id in local ? { ...h, done: { ...h.done, [day]: local[h.id] } } : h));
  const answer = (id: string, done: boolean) => {
    setError(null);
    setLocal((x) => ({ ...x, [id]: done }));
    start(async () => {
      const r = await logHabit(id, day, done).catch(() => ({ error: "Couldn't save. Check your signal and try again." }));
      if (r.error) {
        setError(r.error);
        setLocal((x) => Object.fromEntries(Object.entries(x).filter(([k]) => k !== id)));
      }
    });
  };
  return { rows, left: habitsLeft(rows, day), error, answer };
}

/** The habits part of the evening check-in: the only place habits are logged. */
export function HabitAnswers({ rows, day, error, answer, bare }: { bare?: boolean; rows: Habit[]; day: string; error: string | null; answer: (id: string, done: boolean) => void }) {
  if (!rows.length) return null;
  const vices = rows.filter((h) => h.kind === "cut");
  const vicesLeft = habitsLeft(vices, day);
  const row = (h: Habit) => (
    <div key={h.id} role="group" aria-label={h.name} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, minHeight: 48 }}>
      <span style={{ fontSize: 17, fontWeight: 700 }}>{h.name}</span>
      <span style={{ display: "flex", gap: 6, flexShrink: 0 }}>
        {([true, false] as const).map((v) => {
          const on = h.done[day] === v;
          // Green is the good answer: yes for a habit to build, no for one to cut.
          const fill = v === (h.kind === "build") ? "var(--good-fill)" : "var(--bad-fill)";
          return (
            <button key={String(v)} type="button" aria-pressed={on} onClick={() => answer(h.id, v)}
              style={{ minWidth: 60, minHeight: 48, borderRadius: 12, font: "inherit", fontSize: 16, fontWeight: 700, cursor: "pointer",
                border: `1px solid ${on ? fill : "var(--line-strong)"}`, background: on ? fill : "var(--surface)", color: on ? "#fff" : "var(--navy)" }}>
              {v ? "Yes" : "No"}
            </button>
          );
        })}
      </span>
    </div>
  );
  return (
    <div style={{ display: "grid", gap: 10, ...(bare ? {} : { borderTop: "1px solid var(--line-strong)", paddingTop: 18 }) }}>
      {bare ? null : <p className="sec">Habits</p>}
      {rows.filter((h) => h.kind === "build").map(row)}
      {vices.length ? (
        <details>
          <summary style={{ minHeight: 48, display: "list-item", paddingTop: 10, fontSize: 17, fontWeight: 700, cursor: "pointer" }}>Vices{vicesLeft ? <span style={{ color: "var(--ember-text)" }}> ({vicesLeft} left)</span> : null}</summary>
          <div style={{ display: "grid", gap: 12, paddingTop: 8 }}>{vices.map(row)}</div>
        </details>
      ) : null}
      {error ? <p className="err">{error}</p> : null}
    </div>
  );
}
