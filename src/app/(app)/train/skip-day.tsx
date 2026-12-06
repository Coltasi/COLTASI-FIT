"use client";

import { useState, useTransition, type CSSProperties } from "react";
import { Sheet } from "@/components/sheet";
import { skipDay, undoSkipDay } from "./actions";
import { SKIP_DAY_LABEL, SKIP_DAY_REASONS, dayOffStatus, isPlanned, type SkipDayReason } from "@/lib/skip-day";

/** "Not lifting today" on Train: rest day, other sport, or a skip with a reason (note optional). The same workout stays next. */
export function SkipDayButton({ dayId, dayName, date, initial, label = "Rest or skip today", className = "ghost", style }: {
  dayId: string | null;
  dayName: string | null;
  /** A past day picked on the history calendar; today when left out. */
  date?: string;
  /** Changing a day already marked. */
  initial?: { reason: SkipDayReason; note: string | null };
  label?: string;
  className?: string;
  style?: CSSProperties;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<SkipDayReason | null>(initial?.reason ?? null);
  const [note, setNote] = useState(initial?.note ?? "");
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const save = () => {
    if (!reason) { setErr("Pick a reason."); return; }
    start(async () => {
      const e = await skipDay(dayId, dayName, reason, note, date);
      if (e) setErr(e); else setOpen(false);
    });
  };

  return (
    <>
      <button type="button" className={className} style={style} onClick={() => { setErr(null); setOpen(true); }}>{label}</button>
      {open ? (
        <Sheet title={date ? "Not lifting this day" : "Not lifting today"} onClose={() => setOpen(false)}>
          <p style={{ fontSize: 16, lineHeight: 1.45, color: "var(--muted)" }}>{dayName && !date ? `${dayName} stays next, so nothing gets dropped. ` : ""}Your coach will see why.</p>
          <div role="radiogroup" aria-label="Why" style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 8 }}>
            {SKIP_DAY_REASONS.map((r) => {
              const on = reason === r;
              return (
                <button key={r} type="button" role="radio" aria-checked={on} onClick={() => { setReason(r); setErr(null); }}
                  style={{ minHeight: 52, padding: "8px 10px", borderRadius: 12, fontSize: 16, fontWeight: 700, cursor: "pointer", fontFamily: "inherit", lineHeight: 1.25,
                    background: on ? "var(--navy-fill)" : "var(--surface)", color: on ? "#fff" : "var(--navy)",
                    border: on ? "1px solid var(--navy-fill)" : "1px solid var(--line-strong)" }}>
                  {SKIP_DAY_LABEL[r]}
                </button>
              );
            })}
          </div>
          <label>
            <span className="flab">Note for your coach · optional</span>
            <textarea className="fld" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} placeholder={reason === "sport" ? "e.g. 2 hours mountain biking" : "Anything worth knowing"} />
          </label>
          {err ? <p className="err" role="alert">{err}</p> : null}
          <button type="button" className="btn" disabled={pending} onClick={save}>{pending ? "Saving…" : reason && isPlanned(reason) ? `Save ${SKIP_DAY_LABEL[reason].toLowerCase()}` : date ? "Save skip" : "Skip today"}</button>
        </Sheet>
      ) : null}
    </>
  );
}

/** Shown on Train once today is a rest day, another sport, or skipped. */
export function SkippedToday({ dayName, reason, note }: { dayName: string | null; reason: SkipDayReason; note: string | null }) {
  const [pending, start] = useTransition();
  return (
    <section className="card cream" aria-label="Not lifting today" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
      <div>
        <p className="lab" style={{ color: "var(--rust)", fontWeight: 800 }}>{dayOffStatus(reason)}</p>
        <p style={{ fontSize: 17, fontWeight: 700, marginTop: 4, lineHeight: 1.35 }}>{dayName ? `${dayName} stays next.` : "Your next workout stays next."} {reason === "sport" ? "Enjoy it." : "Rest up."}</p>
        {note ? <p className="cap" style={{ marginTop: 4, lineHeight: 1.45 }}>{note}</p> : null}
      </div>
      <div>
        <button type="button" className="pill" disabled={pending} onClick={() => start(() => undoSkipDay())}>{pending ? "Undoing…" : "Undo"}</button>
      </div>
    </section>
  );
}
