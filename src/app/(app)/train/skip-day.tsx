"use client";

import { useState, type CSSProperties } from "react";
import { useRouter } from "next/navigation";
import { Sheet } from "@/components/sheet";
import { enqueue, flushMe } from "@/lib/offline/outbox";
import { useSync } from "@/lib/offline/use-sync";
import { phoneToday } from "@/lib/offline/me";
import { queuedSkip } from "@/lib/offline/me-state";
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
  const router = useRouter();
  const [pending, setPending] = useState(false);

  const save = async () => {
    if (!reason) { setErr("Pick a reason."); return; }
    setPending(true);
    try {
      // Always dated on the phone, so a late sync marks the right day.
      await enqueue({ a: "skipDay", dayId, dayName, reason, note, date: date ?? phoneToday() });
      setOpen(false);
      if (await flushMe()) router.refresh();
    } catch {
      setErr("This phone couldn't store that. Try again.");
    }
    setPending(false);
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
          <button type="button" className="btn" disabled={pending} onClick={() => void save()}>{pending ? "Saving…" : reason && isPlanned(reason) ? `Save ${SKIP_DAY_LABEL[reason].toLowerCase()}` : date ? "Save skip" : "Skip today"}</button>
        </Sheet>
      ) : null}
    </>
  );
}

/** Shown on Train once today is a rest day, another sport, or skipped, including one still waiting to sync. */
export function DayOff({ skip }: { skip: { dayName: string | null; reason: SkipDayReason; note: string | null } | null }) {
  const router = useRouter();
  const queued = queuedSkip(useSync().items.map((q) => q.op), phoneToday());
  const [undone, setUndone] = useState(false);
  const [pending, setPending] = useState(false);
  const shown = queued === "undone" ? null : queued ?? (undone ? null : skip);
  if (!shown) return null;
  const { dayName, reason, note } = shown;
  const undo = async () => {
    setPending(true);
    try {
      await enqueue({ a: "undoSkipDay", date: phoneToday() });
      setUndone(true);
      if (await flushMe()) { router.refresh(); setUndone(false); }
    } catch {}
    setPending(false);
  };
  return (
    <section className="card cream" aria-label="Not lifting today" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
      <div>
        <p className="lab" style={{ color: "var(--ember-text)", fontWeight: 800 }}>{dayOffStatus(reason)}</p>
        <p style={{ fontSize: 17, fontWeight: 700, marginTop: 4, lineHeight: 1.35 }}>{dayName ? `${dayName} stays next.` : "Your next workout stays next."} {reason === "sport" ? "Enjoy it." : "Rest up."}</p>
        {note ? <p className="cap" style={{ marginTop: 4, lineHeight: 1.45 }}>{note}</p> : null}
      </div>
      <div>
        <button type="button" className="pill" disabled={pending} onClick={() => void undo()}>{pending ? "Undoing…" : "Undo"}</button>
      </div>
    </section>
  );
}
