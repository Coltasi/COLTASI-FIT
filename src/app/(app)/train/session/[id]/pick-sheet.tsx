"use client";

import { useState } from "react";
import { lastLine, searchCandidates } from "@/components/exercise-search";
import { Ring, Sheet } from "@/components/sheet";
import type { Candidate } from "@/lib/data";
import { isAbMove } from "@/lib/library";
import type { Units } from "@/lib/units";
import { rowBtn } from "./parts";

export function PickSheet({ mode, title, options, all, units, pending, onClose, onApply }: {
  mode: "swap" | "add"; title: string; options: Candidate[]; all: Candidate[]; units: Units; pending: boolean;
  onClose: () => void; onApply: (names: string[]) => void;
}) {
  const [picks, setPicks] = useState<string[]>([]);
  const [own, setOwn] = useState("");
  const names = [...picks, ...(own.trim() ? [own.trim()] : [])];
  const n = names.length;
  // Typing searches the whole library (synonyms count: "kb swings" finds Kettlebell Swing).
  const q = own.trim();
  const shown = q ? searchCandidates(all, q, 8) : options;
  const noMatch = q.length > 0 && shown.length === 0;
  return (
    <Sheet title={title} onClose={onClose}>
      <p className="cap">{mode === "swap" ? "Pick one or more. Next time this day comes up, your swap is kept." : "Added lifts are kept for next time too."}</p>
      {shown.length || picks.length ? (
        <div className="card flat clip">
          {[...picks.filter((p) => !shown.some((o) => o.name === p)).map((p) => all.find((o) => o.name === p) ?? options.find((o) => o.name === p) ?? { name: p, last: null }), ...shown].map((o) => {
            const on = picks.includes(o.name);
            return (
              <button key={o.name} type="button" className="row" aria-pressed={on}
                onClick={() => { setPicks(on ? picks.filter((x) => x !== o.name) : [...picks, o.name]); if (!on) setOwn(""); }}
                style={{ ...rowBtn, background: on ? "var(--tint-ember-soft)" : "transparent" }}>
                <Ring on={on} />
                <span style={{ flexGrow: 1, minWidth: 0 }}>
                  <span className="ln" style={{ display: "block" }}>{o.name}</span>
                  <span className="cap">{lastLine(o, units)}</span>
                </span>
              </button>
            );
          })}
        </div>
      ) : null}
      <form onSubmit={(e) => { e.preventDefault(); onApply(names); }} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <label style={{ display: "block" }}><span className="flab">Search or type your own</span>
          <input className="fld" value={own} onChange={(e) => setOwn(e.target.value)} placeholder="e.g. KB swings" autoComplete="off" />
          {isAbMove(q) ? <span className="cap">That&apos;s an ab move. It goes to your ab finisher.</span> : noMatch ? <span className="cap">No match. It will be added as a new exercise.</span> : null}
        </label>
        <button type="submit" className="btn" disabled={pending || !n}>
          {pending ? "Saving…" : mode === "swap" ? (n ? `Swap in ${n}` : "Swap") : (n ? `Add ${n}` : "Add")}
        </button>
      </form>
    </Sheet>
  );
}
