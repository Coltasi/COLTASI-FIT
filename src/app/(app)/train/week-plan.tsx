"use client";

import Link from "next/link";
import { useState } from "react";
import { IconCheck } from "@/components/icons";
import { tint } from "@/lib/day-colors";

export type DoneTile = { id: string; dow: string; label: string; color: string };
export type TodoTile = { id: string; label: string; color: string; isNext: boolean; nextLabel: string };
export type PlanDay = { id: string; name: string; color: string; lifts: { name: string; plan: string }[] };

const tile = { borderRadius: 14, minHeight: 72, padding: "8px 0", overflow: "hidden" as const, display: "flex", flexDirection: "column" as const, alignItems: "center", justifyContent: "center", gap: 2, minWidth: 0, textAlign: "center" as const };
const label = { fontSize: 14, fontWeight: 800, lineHeight: 1.15, letterSpacing: "-0.01em", whiteSpace: "nowrap" as const };
const small = { fontSize: 14, fontWeight: 600, opacity: 0.85 };

/**
 * Train: one card for the week. This week = workouts done (solid, in each workout's colour) then what's left,
 * with the next one outlined in orange. Next week = the following workouts in the rotation; tapping one opens
 * its exercise list right here (no page reload).
 */
export function WeekPlan({ done, todo, nextWeek, count, cap }: { done: DoneTile[]; todo: TodoTile[]; nextWeek: PlanDay[]; count: number; cap: number }) {
  const [open, setOpen] = useState<number | null>(null);
  const cols = Math.max(cap, done.length + todo.length);
  const full = count >= cap;
  const sel = open == null ? null : nextWeek[open];

  return (
    <section className="card" style={{ padding: 16, display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 14 }} aria-label="Your week">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
        <h2 className="sec">This week</h2>
        <span className={`tag ${full ? "jade" : "ember"}`}>{count} of {cap} done</span>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gap: 5 }}>
        {done.map((d) => (
          <Link prefetch={false} key={d.id} href={`/train/session/${d.id}`} style={{ ...tile, background: d.color, color: "#fff" }}>
            <span style={small}>{d.dow}</span>
            <span style={label}>{d.label}</span>
            <IconCheck size={16} />
          </Link>
        ))}
        {todo.map((d) => (
          <Link prefetch={false} scroll={false} key={d.id} href={`/train?day=${d.id}`}
            style={{ ...tile, background: d.isNext ? "#fff" : tint(d.color), color: d.color, border: d.isNext ? "2.5px solid var(--ember)" : "none" }}>
            <span style={{ ...small, color: d.isNext ? "var(--rust)" : d.color }}>{d.isNext ? d.nextLabel : "To do"}</span>
            <span style={label}>{d.label}</span>
          </Link>
        ))}
      </div>

      {nextWeek.length ? (
        <>
          <div style={{ height: 1, background: "var(--line-soft)" }} />
          <h2 className="sec">Next week</h2>
          <div role="tablist" aria-label="Next week's workouts" style={{ display: "grid", gridTemplateColumns: `repeat(${nextWeek.length}, minmax(0, 1fr))`, gap: 5 }}>
            {nextWeek.map((d, i) => {
              const on = open === i;
              return (
                <button key={`${d.id}-${i}`} type="button" role="tab" aria-selected={on} onClick={() => setOpen(on ? null : i)}
                  style={{ ...tile, cursor: "pointer", font: "inherit", background: on ? d.color : tint(d.color), color: on ? "#fff" : d.color, border: 0 }}>
                  <span style={small}>{i + 1}</span>
                  <span style={label}>{d.name}</span>
                </button>
              );
            })}
          </div>
          {sel ? (
            <div style={{ borderRadius: 14, background: tint(sel.color, 10), borderLeft: `5px solid ${sel.color}`, padding: "12px 14px", display: "grid", gap: 8 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <p style={{ fontSize: 18, fontWeight: 800, color: sel.color }}>{sel.name}</p>
                <span className="cap">{sel.lifts.length} exercises</span>
              </div>
              {sel.lifts.map((l, i) => (
                <div key={i} style={{ display: "flex", alignItems: "baseline", gap: 10 }}>
                  <span style={{ fontSize: 16, fontWeight: 600, flex: 1, minWidth: 0 }}>{l.name}</span>
                  <span className="cap" style={{ textAlign: "right", maxWidth: "45%" }}>{l.plan}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="cap">Tap a workout to see what&apos;s in it. The order picks up wherever you leave off.</p>
          )}
        </>
      ) : null}
    </section>
  );
}
