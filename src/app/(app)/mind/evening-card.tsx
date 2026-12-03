"use client";

import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import { CoachMark } from "@/components/ui";
import { EVENING_Q, eveningDone, type EveningKey, type EveningRow, type EveningWeek } from "@/lib/mind";
import { reflectEvening, saveEvening, saveEveningNote } from "./actions";

/** Chosen answer: terracotta, same as a ticked supplement. */
const ON = { background: "var(--rust)", color: "#fff" } as const;

/**
 * Evening check-in: four questions, each a four-step answer, each with an optional note.
 * Taps save on their own. Once all four are answered the Coach reads them (and the week) and replies here.
 */
export function EveningCard({ day, row, week }: { day: string; row: EveningRow | null; week: EveningWeek }) {
  const [, start] = useTransition();
  const base: EveningRow = row ?? { day, enjoyed: null, connected: null, spoke_up: null, stress: null };
  const [v, setV] = useOptimistic(base, (cur, patch: Partial<EveningRow>) => ({ ...cur, ...patch }));
  const [coach, setCoach] = useState<string | null>(row?.coach_note ?? null);
  const [reading, setReading] = useState(false);
  // Bumped on every change once all four are answered; the Coach re-reads a moment after the last one.
  const [rev, setRev] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!rev) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      setReading(true);
      const r = await reflectEvening(day);
      setReading(false);
      if (r.note) setCoach(r.note);
    }, 1500);
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [rev, day]);

  const tap = (k: EveningKey, level: number) => {
    const next = v[k] === level ? null : level;
    start(async () => {
      setV({ [k]: next });
      await saveEvening(day, k, next);
      if (eveningDone({ ...v, [k]: next })) setRev((n) => n + 1);
    });
  };
  const note = async (k: EveningKey, text: string) => {
    await saveEveningNote(day, k, text);
    if (eveningDone(v)) setRev((n) => n + 1);
  };
  const done = eveningDone(v);

  return (
    <section id="evening" className="card" style={{ padding: 16, display: "grid", gap: 20, scrollMarginTop: 16 }} aria-label="Evening check-in">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
        <p className="sec">Evening check-in</p>
        {done ? <span className="tag jade">Done</span> : null}
      </div>

      {EVENING_Q.map((q) => (
        <div key={q.k} style={{ display: "grid", gap: 8 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10 }}>
            <p style={{ fontSize: 17, fontWeight: 700 }}>{q.q}</p>
            {week.logged ? <span className="tag neutral" style={{ flexShrink: 0 }}>{week[q.k]} / 7</span> : null}
          </div>
          <div className="segc" role="radiogroup" aria-label={q.q} style={{ gridTemplateColumns: "repeat(4, minmax(0,1fr))" }}>
            {q.opts.map((l, i) => (
              <button key={l} type="button" role="radio" aria-checked={v[q.k] === i + 1} className={v[q.k] === i + 1 ? "on" : undefined}
                style={{ ...(v[q.k] === i + 1 ? ON : {}), padding: "0 2px", lineHeight: 1.1, textAlign: "center" }} onClick={() => tap(q.k, i + 1)}>{l}</button>
            ))}
          </div>
          <Note k={q.k} prompt={q.note} initial={row?.[`${q.k}_note`] ?? ""} onSave={note} />
        </div>
      ))}

      {reading || coach ? (
        <div className="card cream" role="status" style={{ padding: "14px 16px", display: "flex", gap: 12, alignItems: "flex-start" }}>
          <CoachMark size={30} />
          <div style={{ minWidth: 0 }}>
            <p style={{ fontSize: 14, fontWeight: 800, letterSpacing: ".06em", color: "var(--rust)" }}>COACH</p>
            <p style={{ fontSize: 17, lineHeight: 1.45, color: "var(--navy)", marginTop: 2 }}>{reading && !coach ? "Reading tonight's check-in…" : coach}</p>
          </div>
        </div>
      ) : done ? null : (
        <p className="cap">Answer all four and the Coach will read them, notes included.</p>
      )}
    </section>
  );
}

/** "Add a note" button that opens a text box; saves when you leave the box. */
function Note({ k, prompt, initial, onSave }: { k: EveningKey; prompt: string; initial: string; onSave: (k: EveningKey, t: string) => Promise<void> }) {
  const [open, setOpen] = useState(!!initial);
  const [text, setText] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle");
  if (!open) {
    return (
      <button type="button" className="pill" onClick={() => setOpen(true)} style={{ justifySelf: "start" }}>+ Add a note</button>
    );
  }
  return (
    <div style={{ display: "grid", gap: 4 }}>
      <textarea className="fld" rows={2} value={text} placeholder={prompt} aria-label={prompt} maxLength={1000} autoFocus={!initial}
        onChange={(e) => { setText(e.target.value); setState("idle"); }}
        onBlur={async () => {
          if (text.trim() === saved.trim()) return;
          setState("saving");
          await onSave(k, text);
          setSaved(text); setState("saved");
        }}
        style={{ resize: "vertical", minHeight: 64, fontSize: 16, lineHeight: 1.4, padding: "10px 12px" }} />
      {state !== "idle" ? <p className="cap" style={{ color: state === "saved" ? "var(--jade)" : undefined, fontWeight: 600 }}>{state === "saving" ? "Saving…" : "Saved"}</p> : null}
    </div>
  );
}
