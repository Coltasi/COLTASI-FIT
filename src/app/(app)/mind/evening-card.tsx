"use client";

import { useOptimistic, useTransition } from "react";
import { EVENING_YN, STRESS, type EveningRow } from "@/lib/mind";
import { saveEvening } from "./actions";

/** Chosen answer: terracotta, same as a ticked supplement. */
const ON = { background: "var(--rust)", color: "#fff" } as const;

type Field = "enjoyed" | "connected" | "spoke_up" | "stress";
export type EveningWeek = { enjoyed: number; connected: number; spoke_up: number; stressWell: number; logged: number };

/**
 * Evening check-in: four taps, no typing. Each tap saves on its own; tapping the chosen answer again clears it.
 * Never scored: a "No" is just information for the weekly pattern.
 */
export function EveningCard({ day, row, week }: { day: string; row: EveningRow | null; week: EveningWeek }) {
  const [, start] = useTransition();
  const base: EveningRow = row ?? { day, enjoyed: null, connected: null, spoke_up: null, stress: null };
  const [v, setV] = useOptimistic(base, (cur, { f, val }: { f: Field; val: boolean | string | null }) => ({ ...cur, [f]: val }));
  const tap = (f: Field, val: boolean | string) => {
    const next = v[f] === val ? null : val;
    start(async () => { setV({ f, val: next }); await saveEvening(day, f, next); });
  };
  const answered = [v.enjoyed, v.connected, v.spoke_up, v.stress].filter((x) => x != null).length;

  return (
    <section id="evening" className="card" style={{ padding: 16, display: "grid", gap: 16, scrollMarginTop: 16 }} aria-label="Evening check-in">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
        <p className="sec">Evening check-in</p>
        {answered === 4 ? <span className="tag jade">Done</span> : null}
      </div>

      {EVENING_YN.map((q) => (
        <div key={q.k} style={{ display: "grid", gap: 8 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10 }}>
            <p style={{ fontSize: 17, fontWeight: 700 }}>{q.q}</p>
            {week.logged ? <span className="tag neutral" style={{ flexShrink: 0 }}>{week[q.k]} / 7</span> : null}
          </div>
          <div className="segc" role="radiogroup" aria-label={q.q}>
            {([["Yes", true], ["No", false]] as const).map(([l, val]) => (
              <button key={l} type="button" role="radio" aria-checked={v[q.k] === val} className={v[q.k] === val ? "on" : undefined} style={v[q.k] === val ? ON : undefined} onClick={() => tap(q.k, val)}>{l}</button>
            ))}
          </div>
        </div>
      ))}

      <div style={{ display: "grid", gap: 8 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10 }}>
          <p style={{ fontSize: 17, fontWeight: 700 }}>How did you handle stress?</p>
          {week.logged ? <span className="tag neutral" style={{ flexShrink: 0 }}>Well {week.stressWell} / 7</span> : null}
        </div>
        <div className="segc" role="radiogroup" aria-label="How did you handle stress?" style={{ gridTemplateColumns: "repeat(3, minmax(0,1fr))" }}>
          {STRESS.map((s) => (
            <button key={s.v} type="button" role="radio" aria-checked={v.stress === s.v} className={v.stress === s.v ? "on" : undefined} style={v.stress === s.v ? ON : undefined} onClick={() => tap("stress", s.v)}>{s.l}</button>
          ))}
        </div>
      </div>
    </section>
  );
}
