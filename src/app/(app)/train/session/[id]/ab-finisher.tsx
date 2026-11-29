"use client";

import { useState, useTransition } from "react";
import { IconCheck, IconChevron } from "@/components/icons";
import { AB_FINISHER_NAME } from "@/lib/finisher";
import { addFinisherMove, setSessionFinisher } from "../../actions";

type Move = { name: string; dose: string; done?: boolean };

/**
 * Ab finisher as a drop-down: your moves with a tick box each (one is enough), plus "Add your own",
 * which ticks it for today and saves it to your list for next time.
 */
export function AbFinisher({ sessionId, initial, onDone }: { sessionId: string; initial: Move[]; onDone: (done: boolean) => void }) {
  const [moves, setMoves] = useState<Move[]>(initial);
  const [open, setOpen] = useState(!initial.some((m) => m.done));
  const [adding, setAdding] = useState("");
  const [, start] = useTransition();
  const doneCount = moves.filter((m) => m.done).length;

  function tick(i: number) {
    const next = moves.map((m, j) => (j === i ? { ...m, done: !m.done } : m));
    setMoves(next);
    onDone(next.some((m) => m.done));
    start(() => setSessionFinisher(sessionId, { name: AB_FINISHER_NAME, moves: next }));
  }
  function add() {
    const name = adding.trim();
    if (!name) return;
    const exists = moves.findIndex((m) => m.name.toLowerCase() === name.toLowerCase());
    const next = exists >= 0 ? moves.map((m, j) => (j === exists ? { ...m, done: true } : m)) : [...moves, { name, dose: "", done: true }];
    setMoves(next); setAdding(""); onDone(true);
    start(() => addFinisherMove(sessionId, name));
  }

  return (
    <div className="row" style={{ flexDirection: "column", alignItems: "stretch", gap: 0, padding: 0 }}>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open}
        style={{ display: "flex", alignItems: "center", gap: 12, padding: "13px 16px", background: "none", border: 0, cursor: "pointer", font: "inherit", color: "inherit", textAlign: "left", width: "100%" }}>
        <span style={{ width: 28, height: 28, borderRadius: "50%", flexShrink: 0, display: "inline-flex", alignItems: "center", justifyContent: "center",
          background: doneCount ? "var(--rust)" : "transparent", border: doneCount ? "none" : "2px dashed var(--mist)", color: "#fff" }}>
          {doneCount ? <IconCheck size={15} /> : null}
        </span>
        <span style={{ flexGrow: 1 }}>
          <span className="ln" style={{ display: "block" }}>Ab finisher</span>
          <span className="cap" style={{ display: "block", color: doneCount ? "var(--jade)" : undefined }}>
            {doneCount ? `${doneCount} move${doneCount === 1 ? "" : "s"} done` : "Pick at least one"}
          </span>
        </span>
        <IconChevron style={{ transform: open ? "rotate(90deg)" : "none", transition: "transform .15s" }} />
      </button>
      {open ? (
        <div style={{ padding: "0 16px 14px", display: "grid", gap: 6 }}>
          {moves.map((m, i) => (
            <button key={`${m.name}-${i}`} type="button" onClick={() => tick(i)} aria-pressed={!!m.done}
              style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 12px", borderRadius: 12, cursor: "pointer", font: "inherit", textAlign: "left",
                border: `1.5px solid ${m.done ? "var(--rust)" : "var(--line-strong)"}`, background: m.done ? "var(--tint-ember-soft)" : "#fff", color: "var(--navy)" }}>
              <span className="chk" style={{ width: 36, height: 36, ...(m.done ? { background: "var(--rust)", borderColor: "var(--rust)" } : {}) }}>{m.done ? <IconCheck size={18} /> : null}</span>
              <span style={{ flexGrow: 1, minWidth: 0 }}>
                <span style={{ display: "block", fontSize: 17, fontWeight: 700 }}>{m.name}</span>
                {m.dose ? <span className="cap" style={{ display: "block" }}>{m.dose}</span> : null}
              </span>
            </button>
          ))}
          <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
            <input className="fld" value={adding} onChange={(e) => setAdding(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }}
              placeholder="Add your own move" maxLength={80} style={{ flex: 1, minWidth: 0 }} />
            <button type="button" className="btn small" onClick={add} disabled={!adding.trim()}>Add</button>
          </div>
          <p className="cap">Added moves are saved to your list for next time.</p>
        </div>
      ) : null}
    </div>
  );
}
