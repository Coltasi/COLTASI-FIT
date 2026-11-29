"use client";

import { useOptimistic, useTransition } from "react";
import { IconCheck } from "@/components/icons";
import { StackBadge } from "@/components/stack-badge";
import { toggleTick } from "./actions";

export type TickItem = { id: string; name: string; sub: string; kind: "medication" | "supplement"; done: boolean; timing?: string | null };

/** Today's meds and supplements: tap the box to tick one off. */
export function StackTicks({ items, day }: { items: TickItem[]; day: string }) {
  const [, start] = useTransition();
  const [opt, setOpt] = useOptimistic(items, (cur, { id, on }: { id: string; on: boolean }) => cur.map((i) => (i.id === id ? { ...i, done: on } : i)));
  return (
    <div style={{ display: "flex", flexDirection: "column" }}>
      {opt.map((i) => (
        <div key={i.id} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 0" }}>
          <StackBadge name={i.name} kind={i.kind} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <p style={{ fontSize: 17, fontWeight: 700 }}>{i.name}</p>
            {i.sub ? <p className="cap">{i.sub}</p> : null}
          </div>
          <button type="button" className={`chk${i.done ? " on" : ""}`} style={i.done ? { background: "var(--rust)", borderColor: "var(--rust)" } : undefined} aria-pressed={i.done} aria-label={`${i.name} taken`}
            onClick={() => start(async () => { setOpt({ id: i.id, on: !i.done }); await toggleTick(i.id, day, !i.done); })}>
            {i.done ? <IconCheck size={20} /> : null}
          </button>
        </div>
      ))}
    </div>
  );
}
