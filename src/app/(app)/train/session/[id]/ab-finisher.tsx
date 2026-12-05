"use client";

import { useState, useTransition } from "react";
import { IconCheck, IconChevron, IconMinus, IconPlus, IconX } from "@/components/icons";
import { AB_FINISHER_NAME, clampSets, type AbMove } from "@/lib/finisher";
import { saveFinisherList, setSessionFinisher } from "../../actions";

/**
 * Ab finisher as a drop-down: your moves, each with a tick box (one is enough) and a sets control.
 * Sets changes, added moves and removed moves are saved to your list for next time.
 */
export function AbFinisher({ sessionId, initial, onDone }: { sessionId: string; initial: AbMove[]; onDone: (done: boolean) => void }) {
  const [moves, setMoves] = useState<AbMove[]>(initial.map((m) => ({ ...m, sets: clampSets(m.sets) })));
  const [open, setOpen] = useState(!initial.some((m) => m.done));
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState("");
  const [, start] = useTransition();
  const doneCount = moves.filter((m) => m.done).length;

  /** Saves this workout's moves; `keep` also saves the list (names, reps, sets) for next time. */
  function save(next: AbMove[], keep: boolean) {
    setMoves(next);
    onDone(next.some((m) => m.done));
    start(async () => {
      await setSessionFinisher(sessionId, { name: AB_FINISHER_NAME, moves: next });
      if (keep) await saveFinisherList(next.map(({ name, dose, sets }) => ({ name, dose, sets })));
    });
  }
  const tick = (i: number) => save(moves.map((m, j) => (j === i ? { ...m, done: !m.done } : m)), false);
  const setSets = (i: number, d: number) => save(moves.map((m, j) => (j === i ? { ...m, sets: clampSets((m.sets ?? 3) + d) } : m)), true);
  const remove = (i: number) => save(moves.filter((_, j) => j !== i), true);
  function add() {
    const name = adding.trim().replace(/\s+/g, " ");
    if (!name) return;
    setAdding("");
    if (moves.some((m) => m.name.toLowerCase() === name.toLowerCase())) return;
    save([...moves, { name, dose: "", sets: 3, done: false }], true);
  }

  const stepBtn = { width: 40, height: 40, borderRadius: 12, border: "1px solid var(--line-strong)", background: "var(--surface)", display: "inline-flex", alignItems: "center", justifyContent: "center", cursor: "pointer", color: "var(--navy)", flexShrink: 0 } as const;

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
        <div style={{ padding: "0 16px 14px", display: "grid", gap: 8 }}>
          {moves.map((m, i) => (
            <div key={`${m.name}-${i}`} style={{ display: "flex", alignItems: "flex-start", gap: 12, padding: "10px 10px 10px 12px", borderRadius: 14,
              border: `1.5px solid ${m.done ? "var(--rust)" : "var(--line-strong)"}`, background: m.done ? "var(--tint-ember-soft)" : "var(--surface)" }}>
              {editing ? (
                <button type="button" onClick={() => remove(i)} aria-label={`Remove ${m.name}`} style={{ ...stepBtn, color: "var(--crimson)", borderColor: "var(--tint-crimson)", background: "var(--tint-crimson)" }}><IconX size={16} /></button>
              ) : (
                <button type="button" onClick={() => tick(i)} aria-pressed={!!m.done} aria-label={`${m.name} done`} className="chk"
                  style={m.done ? { background: "var(--rust)", borderColor: "var(--rust)" } : undefined}>{m.done ? <IconCheck size={18} /> : null}</button>
              )}
              <div style={{ flexGrow: 1, minWidth: 0, display: "grid", gap: 8 }}>
                <button type="button" onClick={() => !editing && tick(i)} style={{ background: "none", border: 0, padding: 0, textAlign: "left", font: "inherit", color: "var(--navy)", cursor: editing ? "default" : "pointer" }}>
                  <span style={{ display: "block", fontSize: 17, fontWeight: 700 }}>{m.name}</span>
                  {m.dose ? <span className="cap" style={{ display: "block" }}>{m.dose}</span> : null}
                </button>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }} aria-label={`${m.name} sets`}>
                  <button type="button" style={stepBtn} onClick={() => setSets(i, -1)} aria-label="One set fewer" disabled={(m.sets ?? 3) <= 1}><IconMinus size={14} /></button>
                  <span style={{ fontSize: 16, fontWeight: 700, minWidth: 56, textAlign: "center" }}><span className="num" style={{ fontSize: 18 }}>{m.sets ?? 3}</span> sets</span>
                  <button type="button" style={stepBtn} onClick={() => setSets(i, 1)} aria-label="One more set" disabled={(m.sets ?? 3) >= 10}><IconPlus size={14} /></button>
                </div>
              </div>
            </div>
          ))}

          <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
            <input className="fld" value={adding} onChange={(e) => setAdding(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }}
              placeholder="Add your own move" maxLength={80} style={{ flex: 1, minWidth: 0 }} />
            <button type="button" className="btn small" onClick={add} disabled={!adding.trim()}>Add</button>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <p className="cap" style={{ flex: 1, minWidth: 160 }}>Changes are saved to your list for next time.</p>
            <button type="button" className="pill" onClick={() => setEditing(!editing)}>{editing ? "Done" : "Edit list"}</button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
