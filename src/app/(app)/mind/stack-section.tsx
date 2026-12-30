"use client";

import { useState, type ReactNode } from "react";
import { addDays, fmtDay } from "@/lib/dates";
import { TIMING_LABEL, doseText, type StackItem } from "@/lib/mind";
import { StackTicks } from "./stack-ticks";

/** Today's meds and supplements, with a way back to tick yesterday's. */
export function StackSection({ day, items, ticks, edit }: { day: string; items: StackItem[]; ticks: { item_id: string; day: string }[]; edit: ReactNode }) {
  const yesterday = addDays(day, -1);
  const [showPast, setShowPast] = useState(false);
  // Both stay mounted once opened, so switching back and forth keeps what was just tapped.
  const [opened, setOpened] = useState(false);
  const rows = (on: string) => {
    const done = new Set(ticks.filter((t) => t.day === on).map((t) => t.item_id));
    return items
      .filter((i) => (on === day ? !i.stopped_on : i.started_on <= on && (!i.stopped_on || i.stopped_on > on)))
      .sort((a, b) => a.kind.localeCompare(b.kind))
      .map((i) => ({
        id: i.id, name: i.name, kind: i.kind, done: done.has(i.id), timing: i.timing,
        sub: [doseText(i), i.timing ? TIMING_LABEL[i.timing]?.toLowerCase() : null].filter(Boolean).join(" · "),
      }));
  };
  const todays = rows(day);
  const past = rows(yesterday);
  return (
    <section className="card" style={{ padding: 16, display: "grid", gap: 6 }} aria-label={showPast ? "Yesterday's stack" : "Today's stack"}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
        <div>
          <p className="sec">{showPast ? "Yesterday's stack" : "Stack"}</p>
          <p className="cap" style={{ fontWeight: 700, color: showPast ? "var(--ember-text)" : undefined }}>{showPast ? fmtDay(yesterday) : `Today, ${fmtDay(day)}`}</p>
        </div>
        {showPast ? null : edit}
      </div>
      {past.length ? (
        <button type="button" className="pill" style={{ justifySelf: "start" }} onClick={() => { setOpened(true); setShowPast(!showPast); }}>
          {showPast ? "Back to today" : "Missed yesterday?"}
        </button>
      ) : null}
      <div hidden={showPast}>
        {todays.length ? <StackTicks key={day} items={todays} day={day} /> : <p className="cap" style={{ paddingTop: 4 }}>Add the meds and supplements you take, and tick them off each day.</p>}
      </div>
      {opened ? <div hidden={!showPast}><StackTicks key={yesterday} items={past} day={yesterday} /></div> : null}
    </section>
  );
}
