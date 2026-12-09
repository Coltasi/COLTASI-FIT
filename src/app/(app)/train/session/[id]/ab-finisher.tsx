"use client";

import { useState, useTransition } from "react";
import { IconCheck, IconMinus, IconPlus } from "@/components/icons";
import { AB_FINISHER_NAME, clampSets, pickSurprise, type AbMove, type AbPick } from "@/lib/finisher";
import { addFinisherMove, setSessionFinisher } from "../../actions";

/** Sets is narrow, the last column (a date) widest, so MM-DD-YYYY never wraps. */
export const cols = (n: number) => (n === 3 ? "minmax(0, 0.6fr) minmax(0, 1fr) minmax(0, 1.2fr)" : "minmax(0, 0.6fr) minmax(0, 1.6fr)");
const mdy = (iso: string) => `${iso.slice(5, 7)}-${iso.slice(8, 10)}-${iso.slice(0, 4)}`;

/**
 * Ab finisher: no fixed list. Surprise me picks a move from your past finishers and a few built-ins,
 * skipping what you did last workout and favouring what you haven't done for longest.
 * Another one swaps a move you haven't ticked; Add my own adds any move and keeps it for next time.
 */
export function AbFinisher({ sessionId, initial, pool, skip, onDone }: {
  sessionId: string; initial: AbMove[]; pool: AbPick[]; skip: string[]; onDone: (done: boolean) => void;
}) {
  const [moves, setMoves] = useState<AbMove[]>(initial.map((m) => ({ ...m, sets: clampSets(m.sets) })));
  const [adding, setAdding] = useState<string | null>(null);
  const [empty, setEmpty] = useState(false);
  const [editing, setEditing] = useState<number | null>(null);
  const [, start] = useTransition();
  const doneCount = moves.filter((m) => m.done).length;
  const lastDone = (name: string) => pool.find((p) => p.name.toLowerCase() === name.toLowerCase())?.lastDone ?? null;

  function save(next: AbMove[], keepName?: string) {
    setMoves(next);
    onDone(next.some((m) => m.done));
    start(async () => {
      await setSessionFinisher(sessionId, { name: AB_FINISHER_NAME, moves: next });
      // A move you typed in joins your own moves, so Surprise me can pick it on later days.
      if (keepName) await addFinisherMove(keepName);
    });
  }

  /** Adds a surprise, or (with `replace`) swaps that move for a different one. */
  function surprise(replace?: number) {
    const exclude = [...skip, ...moves.map((m) => m.name)];
    const pick = pickSurprise(pool, exclude);
    if (!pick) { setEmpty(true); return; }
    setEmpty(false);
    const move: AbMove = { name: pick.name, dose: pick.dose, sets: pick.sets, done: false };
    save(replace == null ? [...moves, move] : moves.map((m, i) => (i === replace ? move : m)));
  }
  const tick = (i: number) => save(moves.map((m, j) => (j === i ? { ...m, done: !m.done } : m)));
  const patch = (i: number, p: Partial<AbMove>) => save(moves.map((m, j) => (j === i ? { ...m, ...p } : m)));
  const remove = (i: number) => { setEditing(null); save(moves.filter((_, j) => j !== i)); };
  function addOwn() {
    const name = (adding ?? "").trim().replace(/\s+/g, " ").slice(0, 80);
    setAdding(null);
    if (!name || moves.some((m) => m.name.toLowerCase() === name.toLowerCase())) return;
    save([...moves, { name, dose: "", sets: 3, done: false }], name);
  }

  return (
    <div className="row" style={{ flexDirection: "column", alignItems: "stretch", gap: 12, padding: 16 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        {doneCount ? (
          <span style={{ width: 26, height: 26, borderRadius: "50%", background: "var(--navy-fill)", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}><IconCheck size={14} /></span>
        ) : (
          <span style={{ width: 26, height: 26, borderRadius: "50%", border: "1.5px solid var(--check-line)", flexShrink: 0 }} />
        )}
        <span style={{ flexGrow: 1, minWidth: 0 }}>
          <span className="ln" style={{ display: "block", color: doneCount ? "var(--muted)" : "var(--navy)" }}>Ab finisher</span>
          <span className="cap" style={{ display: "block" }}>{moves.length ? (doneCount ? "Done. Nice." : "Tick it when you're done") : "One move is enough"}</span>
        </span>
      </div>

      {moves.map((m, i) => {
        const ld = lastDone(m.name);
        const cells: [string, string][] = [["Sets", String(m.sets ?? 3)], ...(m.dose ? [["Reps", m.dose] as [string, string]] : []), ["Last done", ld ? mdy(ld) : "New"]];
        return (
          <div key={`${m.name}-${i}`} className="card" style={{ padding: "14px 16px", display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <span style={{ flex: 1, minWidth: 0, fontSize: 17, fontWeight: 700, color: m.done ? "var(--muted)" : "var(--navy)" }}>{m.name}</span>
              <button type="button" onClick={() => tick(i)} aria-pressed={!!m.done} aria-label={`${m.name} done`} className={`chk${m.done ? " on" : ""}`}>
                {m.done ? <IconCheck size={18} /> : null}
              </button>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: cols(cells.length), gap: 12 }}>
              {cells.map(([l, v]) => (
                <div key={l} style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                  <span style={{ fontSize: 15, color: "var(--muted)" }}>{l}</span>
                  <span className="disp num" style={{ fontSize: 18, color: "var(--navy)", whiteSpace: "nowrap" }}>{v}</span>
                </div>
              ))}
            </div>
            {editing === i ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 10, borderTop: "1px solid var(--line-soft)", paddingTop: 12 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span style={{ flex: 1, fontSize: 16, fontWeight: 600, color: "var(--navy)" }}>Sets</span>
                  <button type="button" style={stepBtn} aria-label="One set fewer" disabled={(m.sets ?? 3) <= 1} onClick={() => patch(i, { sets: clampSets((m.sets ?? 3) - 1) })}><IconMinus size={14} /></button>
                  <span className="disp num" style={{ minWidth: 32, textAlign: "center", fontSize: 18, color: "var(--navy)" }}>{m.sets ?? 3}</span>
                  <button type="button" style={stepBtn} aria-label="One more set" disabled={(m.sets ?? 3) >= 10} onClick={() => patch(i, { sets: clampSets((m.sets ?? 3) + 1) })}><IconPlus size={14} /></button>
                </div>
                <label style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span style={{ flex: 1, fontSize: 16, fontWeight: 600, color: "var(--navy)" }}>Reps</span>
                  <input className="fld" defaultValue={m.dose} maxLength={40} placeholder="e.g. 10 per side" style={{ width: 170 }}
                    onBlur={(e) => { const v = e.target.value.trim(); if (v !== m.dose) patch(i, { dose: v }); }} />
                </label>
                <div style={{ display: "flex", gap: 8 }}>
                  <button type="button" className="ghost" onClick={() => remove(i)} style={{ height: 44, flex: 1, color: "var(--crimson)" }}>Remove</button>
                  <button type="button" className="btn" onClick={() => setEditing(null)} style={{ height: 44, flex: 1 }}>Done</button>
                </div>
              </div>
            ) : (
              <div style={{ display: "flex", gap: 8 }}>
                {m.done ? null : (
                  <button type="button" className="btn2" onClick={() => surprise(i)}>
                    <Shuffle />Another one
                  </button>
                )}
                <button type="button" className="btn2" onClick={() => setEditing(i)}>Edit</button>
              </div>
            )}
          </div>
        );
      })}

      {empty ? <p className="cap">No other moves to pick from. Add your own below.</p> : null}

      {adding != null ? (
        <div style={{ display: "flex", gap: 8 }}>
          <input className="fld" autoFocus value={adding} onChange={(e) => setAdding(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addOwn(); } }}
            placeholder="e.g. Weighted Dead Bugs" maxLength={80} style={{ flex: 1, minWidth: 0 }} aria-label="Your own ab move" />
          <button type="button" className="btn2" onClick={addOwn}>Add</button>
        </div>
      ) : null}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10 }}>
        <button type="button" onClick={() => surprise()}
          style={{ height: 52, borderRadius: 14, border: "2px solid var(--kingfisher)", background: "var(--surface)", color: "var(--navy)", fontSize: 16, fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center", gap: 8, cursor: "pointer" }}>
          <Shuffle />Surprise me
        </button>
        <button type="button" onClick={() => setAdding(adding == null ? "" : null)}
          style={{ height: 52, borderRadius: 14, border: "1.5px dashed var(--mist)", background: "transparent", color: "var(--navy)", fontSize: 16, fontWeight: 600, display: "flex", alignItems: "center", justifyContent: "center", gap: 8, cursor: "pointer" }}>
          <IconPlus size={16} />Add my own
        </button>
      </div>
    </div>
  );
}

const stepBtn = { width: 44, height: 44, borderRadius: 12, border: "1.5px solid var(--line-strong)", background: "var(--surface)", display: "inline-flex", alignItems: "center", justifyContent: "center", cursor: "pointer", color: "var(--navy)", flexShrink: 0 } as const;

function Shuffle() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--kingfisher)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M16 3h5v5" /><path d="M4 20L21 3" /><path d="M21 16v5h-5" /><path d="M15 15l6 6" /><path d="M4 4l5 5" />
    </svg>
  );
}
