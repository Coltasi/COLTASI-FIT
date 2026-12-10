"use client";

import { useState } from "react";
import { IconCheck } from "@/components/icons";
import { StackBadge } from "@/components/stack-badge";
import { useSync } from "@/lib/offline/use-sync";
import { enqueue } from "@/lib/offline/outbox";

export type TickItem = { id: string; name: string; sub: string; kind: "medication" | "supplement"; done: boolean; timing?: string | null };

/** Today's meds and supplements: tap the box to tick one off. Saved on the phone first. */
export function StackTicks({ items, day }: { items: TickItem[]; day: string }) {
  const queued = useSync().items;
  const [tapped, setTapped] = useState<Record<string, boolean>>({});
  const waiting = new Map<string, boolean>();
  for (const q of queued) if (q.op.a === "tick" && q.op.day === day) waiting.set(q.op.itemId, q.op.on);
  const shown = items.map((i) => ({ ...i, done: tapped[i.id] ?? waiting.get(i.id) ?? i.done }));
  return (
    <div style={{ display: "flex", flexDirection: "column" }}>
      {shown.map((i) => (
        <div key={i.id} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 0" }}>
          <StackBadge name={i.name} kind={i.kind} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <p style={{ fontSize: 17, fontWeight: 700 }}>{i.name}</p>
            {i.sub ? <p className="cap">{i.sub}</p> : null}
          </div>
          <button type="button" className={`chk${i.done ? " on" : ""}`} style={i.done ? { background: "var(--rust)", borderColor: "var(--rust)" } : undefined} aria-pressed={i.done} aria-label={`${i.name} taken`}
            onClick={() => { setTapped((t) => ({ ...t, [i.id]: !i.done })); void enqueue({ a: "tick", itemId: i.id, day, on: !i.done }); }}>
            {i.done ? <IconCheck size={20} /> : null}
          </button>
        </div>
      ))}
    </div>
  );
}
