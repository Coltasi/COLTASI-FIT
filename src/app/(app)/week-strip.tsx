"use client";

import Link from "next/link";
import { useState } from "react";
import { IconChevron } from "@/components/icons";

export type StripDay = {
  date: string; letter: string; name: string; isToday: boolean; future: boolean;
  done: { id: string; title: string }[];
  next: string | null; // today's up-next workout, when nothing is done yet
  inProgress: { id: string; title: string } | null;
};

/**
 * Today's week: seven day buttons, Sunday to Saturday. Nothing shows underneath until you tap a day;
 * then that day's workout (or "rest") appears below. Tap it again to close.
 */
export function WeekStrip({ days }: { days: StripDay[] }) {
  const [sel, setSel] = useState<string | null>(null);
  const d = days.find((x) => x.date === sel) ?? null;
  return (
    <section className="card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 14 }} aria-label="This week">
      <h2 className="sec" style={{ fontSize: 17 }}>This week</h2>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(7, minmax(0,1fr))", gap: 6 }} role="tablist" aria-label="Pick a day">
        {days.map((x) => {
          const done = x.done.length > 0;
          const on = x.date === sel;
          return (
            <button key={x.date} type="button" role="tab" aria-selected={on} aria-label={`${x.name}${done ? ", workout done" : ""}`}
              onClick={() => setSel(on ? null : x.date)}
              style={{ minHeight: 64, borderRadius: 14, border: 0, cursor: "pointer", font: "inherit", padding: "8px 0",
                display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 4,
                background: done ? "var(--navy-fill)" : "var(--surface)", color: done ? "#fff" : "var(--navy)",
                boxShadow: on ? "0 0 0 3px var(--surface), 0 0 0 5.5px var(--navy)" : done ? "none" : x.isToday ? "inset 0 0 0 2.5px var(--rust)" : "inset 0 0 0 1.5px var(--line-strong)" }}>
              <span style={{ fontSize: 16, fontWeight: 800 }}>{x.letter}</span>
              {done ? <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
                : <span style={{ height: 16 }} aria-hidden />}
            </button>
          );
        })}
      </div>

      {d ? (
        <div className="navlist" role="tabpanel">
          {d.done.map((s) => (
            <Link key={s.id} prefetch={false} href={`/train/session/${s.id}`} className="navbtn">
              <span style={{ flex: 1, minWidth: 0 }}>
                <span className="t" style={{ display: "block" }}>{s.title}</span>
                <span className="s" style={{ display: "block" }}>{d.isToday ? "Done today" : `Done ${d.name}`}</span>
              </span>
              <IconChevron className="chev" />
            </Link>
          ))}
          {d.inProgress ? (
            <Link prefetch={false} href={`/train/session/${d.inProgress.id}`} className="btn">Resume {d.inProgress.title}</Link>
          ) : null}
          {!d.done.length && !d.inProgress ? (
            d.next ? (
              <Link prefetch={false} href="/train" className="navbtn">
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span className="t" style={{ display: "block" }}>{d.next}</span>
                  <span className="s" style={{ display: "block" }}>Up next</span>
                </span>
                <IconChevron className="chev" />
              </Link>
            ) : (
              <p style={{ fontSize: 17, color: "var(--muted)", padding: "4px 2px" }}>
                {d.future ? `Nothing logged yet for ${d.name}.` : `No workout on ${d.name}. Rest day.`}
              </p>
            )
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
