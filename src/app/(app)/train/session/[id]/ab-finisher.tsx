"use client";

import { useCallback, useState, useTransition } from "react";
import { IconCheck, IconChevron, IconMinus, IconPlus, IconX } from "@/components/icons";
import { Sheet } from "@/components/sheet";
import { AB_FINISHER_NAME, clampSets, type AbMove } from "@/lib/finisher";
import { saveFinisherList, setSessionFinisher } from "../../actions";

/**
 * Ab finisher as a plain checklist: each move is a name, its sets and one tick box (one move is enough).
 * Sets, adding and removing moves live behind Edit, in a sheet, and are saved to your list for next time.
 */
export function AbFinisher({ sessionId, initial, onDone }: { sessionId: string; initial: AbMove[]; onDone: (done: boolean) => void }) {
  const [moves, setMoves] = useState<AbMove[]>(initial.map((m) => ({ ...m, sets: clampSets(m.sets) })));
  const [open, setOpen] = useState(!initial.some((m) => m.done));
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState("");
  const [, start] = useTransition();
  const doneCount = moves.filter((m) => m.done).length;
  const closeSheet = useCallback(() => setEditing(false), []);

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

  const stepBtn = { width: 44, height: 44, borderRadius: 12, border: "1.5px solid var(--line-strong)", background: "var(--surface)", display: "inline-flex", alignItems: "center", justifyContent: "center", cursor: "pointer", color: "var(--navy)", flexShrink: 0 } as const;
  const setsLine = (m: AbMove) => `${m.sets ?? 3} set${(m.sets ?? 3) === 1 ? "" : "s"}${m.dose ? ` · ${m.dose}` : ""}`;

  return (
    <div className="row" style={{ flexDirection: "column", alignItems: "stretch", gap: 0, padding: 0 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "13px 16px" }}>
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open}
          style={{ display: "flex", alignItems: "center", gap: 12, flexGrow: 1, minWidth: 0, background: "none", border: 0, padding: 0, cursor: "pointer", font: "inherit", color: "inherit", textAlign: "left" }}>
          {doneCount ? (
            <span style={{ width: 26, height: 26, borderRadius: "50%", background: "var(--navy-fill)", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}><IconCheck size={14} /></span>
          ) : (
            <span style={{ width: 26, height: 26, borderRadius: "50%", border: "1.5px solid var(--check-line)", flexShrink: 0 }} />
          )}
          <span style={{ flexGrow: 1, minWidth: 0 }}>
            <span className="ln" style={{ display: "block", color: doneCount ? "var(--muted)" : "var(--navy)" }}>Ab finisher</span>
            <span className="cap" style={{ display: "block" }}>
              {moves.length ? `${doneCount} of ${moves.length} done` : "No moves yet"}
            </span>
          </span>
          <IconChevron style={{ transform: open ? "rotate(90deg)" : "none", transition: "transform .15s", flexShrink: 0 }} />
        </button>
        <button type="button" className="btn2" onClick={() => setEditing(true)} style={{ flexShrink: 0 }}>Edit</button>
      </div>

      {open && moves.length ? (
        <div style={{ padding: "0 16px 14px 54px", display: "grid", gap: 10 }}>
          {moves.map((m, i) => (
            <div key={`${m.name}-${i}`} style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) 44px", gap: 10, alignItems: "center" }}>
              <button type="button" onClick={() => tick(i)} style={{ background: "none", border: 0, padding: 0, textAlign: "left", font: "inherit", cursor: "pointer" }}>
                <span style={{ display: "block", fontSize: 17, fontWeight: 700, color: m.done ? "var(--muted)" : "var(--navy)" }}>{m.name}</span>
                <span className="cap" style={{ display: "block" }}>{setsLine(m)}</span>
              </button>
              <button type="button" onClick={() => tick(i)} aria-pressed={!!m.done} aria-label={`${m.name} done`} className={`chk${m.done ? " on" : ""}`}>
                {m.done ? <IconCheck size={18} /> : null}
              </button>
            </div>
          ))}
        </div>
      ) : null}

      {editing ? (
        <Sheet title="Ab finisher" onClose={closeSheet}>
          {moves.map((m, i) => (
            <div key={`${m.name}-${i}`} style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span style={{ flexGrow: 1, minWidth: 0, fontSize: 17, fontWeight: 700, color: "var(--navy)" }}>{m.name}</span>
              <button type="button" style={stepBtn} onClick={() => setSets(i, -1)} aria-label={`${m.name}: one set fewer`} disabled={(m.sets ?? 3) <= 1}><IconMinus size={14} /></button>
              <span style={{ fontSize: 16, fontWeight: 700, minWidth: 58, textAlign: "center", color: "var(--navy)" }}>{m.sets ?? 3} sets</span>
              <button type="button" style={stepBtn} onClick={() => setSets(i, 1)} aria-label={`${m.name}: one more set`} disabled={(m.sets ?? 3) >= 10}><IconPlus size={14} /></button>
              <button type="button" onClick={() => remove(i)} aria-label={`Remove ${m.name}`} style={{ ...stepBtn, color: "var(--crimson)", borderColor: "var(--tint-crimson)", background: "var(--tint-crimson)" }}><IconX size={16} /></button>
            </div>
          ))}
          <div style={{ display: "flex", gap: 8 }}>
            <input className="fld" value={adding} onChange={(e) => setAdding(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }}
              placeholder="Add a move" maxLength={80} style={{ flex: 1, minWidth: 0 }} />
            <button type="button" className="btn2" onClick={add}>Add</button>
          </div>
          <button type="button" className="btn" onClick={closeSheet}>Done</button>
        </Sheet>
      ) : null}
    </div>
  );
}
