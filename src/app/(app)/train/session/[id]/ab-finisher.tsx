"use client";

import { useState } from "react";
import { IconCheck, IconMinus, IconPlus } from "@/components/icons";
import { AB_FINISHER_NAME, clampSets, pickSurprise, type AbMove, type AbPick } from "@/lib/finisher";
import { enqueue } from "@/lib/offline/outbox";

/** The outer columns fit their content; the middle one takes what's left and wraps, so long reps never run into the date. */
export const cols = (n: number) => (n === 3 ? "auto minmax(0, 1fr) auto" : "minmax(0, 0.6fr) minmax(0, 1.6fr)");
const mdy = (iso: string) => `${iso.slice(5, 7)}-${iso.slice(8, 10)}-${iso.slice(0, 4)}`;

/**
 * One ab finisher per workout, picked for you: never what you did last workout, favouring what you
 * haven't done for longest. Don't like it? Tap the button again for a different one.
 */
export function AbFinisher({ sessionId, initial, pool, skip, onDone, onChange }: {
  sessionId: string; initial: AbMove[]; pool: AbPick[]; skip: string[]; onDone: (done: boolean) => void;
  /** Tells the workout screen the move changed, so its saved copy stays right. */
  onChange?: (moves: AbMove[]) => void;
}) {
  const first = initial[0] ? { ...initial[0], sets: clampSets(initial[0].sets) } : null;
  const [move, setMove] = useState<AbMove | null>(first);
  // Moves already shown this workout, so tapping again keeps giving new ones until the pool runs out.
  const [seen, setSeen] = useState<string[]>(first ? [first.name] : []);
  const [editing, setEditing] = useState(false);
  const [typing, setTyping] = useState<string | null>(null);
  const [listing, setListing] = useState(false);
  // A move set from outside this card (Want more, a typed ab move) replaces the one shown. Done this way,
  // not by remounting the card, so "Pick another" remembers what it has already offered.
  const incoming = first?.name ?? "";
  const [prevIncoming, setPrevIncoming] = useState(incoming);
  if (incoming !== prevIncoming) {
    setPrevIncoming(incoming);
    if (first && first.name !== move?.name) {
      setMove(first);
      setSeen((x) => [...x, first.name]);
      setEditing(false);
    }
  }
  const lastDone = (name: string) => pool.find((p) => p.name.toLowerCase() === name.toLowerCase())?.lastDone ?? null;

  function save(next: AbMove | null, keepName?: string) {
    setMove(next);
    onDone(!!next?.done);
    const moves = next ? [next] : [];
    void enqueue({ a: "finisher", sessionId, finisher: { name: AB_FINISHER_NAME, moves } });
    if (keepName) void enqueue({ a: "finisherMove", name: keepName });
    // Only a new name needs passing up; ticks and sets don't.
    if ((next?.name ?? "") !== (move?.name ?? "")) onChange?.(moves);
  }

  function pick() {
    let p = pickSurprise(pool, [...skip, ...seen]);
    let nextSeen = seen;
    if (!p) { // shown everything: start over, still never last workout's move or the current one
      nextSeen = [];
      p = pickSurprise(pool, [...skip, ...(move ? [move.name] : [])]);
    }
    if (!p) return;
    setSeen([...nextSeen, p.name]);
    setEditing(false);
    save({ name: p.name, dose: p.dose, sets: p.sets, done: false });
  }
  function choose(p: AbPick) {
    setSeen((x) => [...x, p.name]);
    setListing(false);
    setEditing(false);
    save({ name: p.name, dose: p.dose, sets: p.sets, done: false });
  }
  function typeOwn() {
    const name = (typing ?? "").trim().replace(/\s+/g, " ").slice(0, 80);
    setTyping(null);
    if (!name) return;
    save({ name, dose: "", sets: 3, done: false }, name);
  }
  const patch = (p: Partial<AbMove>) => move && save({ ...move, ...p });

  const ld = move ? lastDone(move.name) : null;
  const cells: [string, string][] = move ? [["Sets", String(move.sets ?? 3)], ...(move.dose ? [["Reps", move.dose] as [string, string]] : []), ["Last done", ld ? mdy(ld) : "New"]] : [];

  return (
    <div className="row" style={{ flexDirection: "column", alignItems: "stretch", gap: 12, padding: 16 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        {move ? (
          <span style={{ flexGrow: 1, minWidth: 0 }}>
            <span className="cap" style={{ display: "block" }}>Ab finisher</span>
            <span style={{ display: "block", fontSize: 18, fontWeight: 800, color: move.done ? "var(--muted)" : "var(--navy)" }}>{move.name}</span>
          </span>
        ) : (
          <span style={{ flexGrow: 1, minWidth: 0 }}>
            <span className="ln" style={{ display: "block", color: "var(--navy)" }}>Ab finisher</span>
            <span className="cap" style={{ display: "block" }}>Tap the button and one is picked for you</span>
          </span>
        )}
        {move ? (
          <button type="button" onClick={() => patch({ done: !move.done })} aria-pressed={!!move.done} aria-label={`${move.name} done`} className={`chk${move.done ? " on" : ""}`}>
            {move.done ? <IconCheck size={18} /> : null}
          </button>
        ) : null}
      </div>

      {move ? (
        <div style={{ display: "grid", gridTemplateColumns: cols(cells.length), gap: 12 }}>
          {cells.map(([l, v]) => (
            <div key={l} style={{ display: "flex", flexDirection: "column", gap: 2 }}>
              <span style={{ fontSize: 15, color: "var(--muted)" }}>{l}</span>
              <span className="disp num" style={{ fontSize: 18, color: "var(--navy)", whiteSpace: l === "Reps" ? "normal" : "nowrap" }}>{v}</span>
            </div>
          ))}
        </div>
      ) : null}

      {move && editing ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 10, borderTop: "1px solid var(--line-soft)", paddingTop: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ flex: 1, fontSize: 16, fontWeight: 600, color: "var(--navy)" }}>Sets</span>
            <button type="button" style={stepBtn} aria-label="One set fewer" disabled={(move.sets ?? 3) <= 1} onClick={() => patch({ sets: clampSets((move.sets ?? 3) - 1) })}><IconMinus size={14} /></button>
            <span className="disp num" style={{ minWidth: 32, textAlign: "center", fontSize: 18, color: "var(--navy)" }}>{move.sets ?? 3}</span>
            <button type="button" style={stepBtn} aria-label="One more set" disabled={(move.sets ?? 3) >= 10} onClick={() => patch({ sets: clampSets((move.sets ?? 3) + 1) })}><IconPlus size={14} /></button>
          </div>
          <label style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ flex: 1, fontSize: 16, fontWeight: 600, color: "var(--navy)" }}>Reps</span>
            <input key={move.name} className="fld" defaultValue={move.dose} maxLength={40} placeholder="e.g. 10 per side" style={{ width: 170 }}
              onBlur={(e) => { const v = e.target.value.trim(); if (v !== move.dose) patch({ dose: v }); }} />
          </label>
          <button type="button" className="btn" onClick={() => setEditing(false)} style={{ height: 44 }}>Done</button>
        </div>
      ) : null}

      {typing != null ? (
        <div style={{ display: "flex", gap: 8 }}>
          <input className="fld" autoFocus value={typing} onChange={(e) => setTyping(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); typeOwn(); } }}
            placeholder="e.g. Weighted Dead Bugs" maxLength={80} style={{ flex: 1, minWidth: 0 }} aria-label="Your own ab move" />
          <button type="button" className="btn2" onClick={typeOwn}>Use it</button>
        </div>
      ) : null}

      {move?.done ? null : (
        <button type="button" onClick={pick}
          style={{ height: 52, borderRadius: 14, border: "2px solid var(--kingfisher)", background: "var(--surface)", color: "var(--navy)", fontSize: 17, fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center", gap: 8, cursor: "pointer" }}>
          <Shuffle />{move ? "Pick another" : "Pick my ab finisher"}
        </button>
      )}
      {move?.done || !pool.length ? null : (
        <button type="button" className="btn2" aria-expanded={listing} onClick={() => setListing(!listing)}>
          {listing ? "Hide my moves" : `See all my moves (${pool.length})`}
        </button>
      )}
      {listing && !move?.done ? (
        <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 8 }}>
          {pool.map((p) => (
            <button key={p.name} type="button" className="btn2" aria-pressed={move?.name === p.name} onClick={() => choose(p)}
              style={{ width: "100%", minWidth: 0, height: "auto", minHeight: 48, padding: "8px 14px", justifyContent: "space-between", gap: 12, textAlign: "left", whiteSpace: "normal" }}>
              <span style={{ minWidth: 0 }}>{p.name}</span>
              <span style={{ fontSize: 15, color: "var(--muted)", flexShrink: 0, whiteSpace: "nowrap" }}>{p.lastDone ? mdy(p.lastDone) : "New"}</span>
            </button>
          ))}
        </div>
      ) : null}
      {move?.done ? null : (
        <div style={{ display: "flex", gap: 8 }}>
          {move ? <button type="button" className="btn2" onClick={() => setEditing(!editing)}>Edit</button> : null}
          <button type="button" className="btn2" onClick={() => setTyping(typing == null ? "" : null)}>Type my own</button>
        </div>
      )}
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
