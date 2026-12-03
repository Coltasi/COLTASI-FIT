"use client";

import { useOptimistic, useState, useTransition } from "react";
import { IconCheck } from "@/components/icons";
import { saveStoicTakeaway, setStoicRead } from "./actions";

/**
 * Daily Stoic at the top of Today: the date and the page of today's entry in your book, a Read button,
 * and one line for your own takeaway (the Coach reads it). The book's text never appears in the app.
 */
export function StoicCard({ day, dateLabel, page, read, takeaway }: { day: string; dateLabel: string; page: number; read: boolean; takeaway: string | null }) {
  const [, start] = useTransition();
  const [isRead, setRead] = useOptimistic(read);
  const [saved, setSaved] = useState(takeaway ?? "");
  const [text, setText] = useState(takeaway ?? "");
  const [editing, setEditing] = useState(!takeaway);

  const save = () => {
    const t = text.trim();
    if (t === saved.trim()) { if (t) setEditing(false); return; }
    start(async () => {
      if (t) setRead(true);
      await saveStoicTakeaway(day, t);
      setSaved(t);
      if (t) setEditing(false);
    });
  };

  return (
    <section className="card cream" aria-label="Daily Stoic" style={{ padding: 18, display: "grid", gap: 12, borderLeft: "5px solid var(--rust)" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
        <p style={{ fontSize: 14, fontWeight: 800, letterSpacing: ".06em", color: "var(--rust)" }}>DAILY STOIC · {dateLabel.toUpperCase()}</p>
        {isRead ? <span className="tag jade">Read</span> : null}
      </div>
      <p className="disp" style={{ fontSize: 30, fontWeight: 800, lineHeight: 1.1, color: "var(--navy)" }}>Page {page}</p>

      {saved && !editing ? (
        <button type="button" onClick={() => setEditing(true)} aria-label="Edit your takeaway"
          style={{ background: "none", border: 0, padding: 0, textAlign: "left", cursor: "pointer", font: "inherit" }}>
          <span style={{ display: "block", fontSize: 14, fontWeight: 700, color: "var(--muted)" }}>Your takeaway</span>
          <span className="disp" style={{ display: "block", fontSize: 20, fontWeight: 700, lineHeight: 1.35, color: "var(--navy)", marginTop: 4 }}>&ldquo;{saved}&rdquo;</span>
        </button>
      ) : (
        <>
          <p style={{ fontSize: 16, lineHeight: 1.4, color: "var(--muted)" }}>Read today&apos;s entry in your book, then write the one line you&apos;re taking from it.</p>
          <textarea className="fld" rows={2} maxLength={300} value={text} onChange={(e) => setText(e.target.value)} onBlur={save}
            placeholder="Your takeaway, in your words" aria-label="Your takeaway from today's entry"
            style={{ resize: "vertical", minHeight: 60, fontSize: 16, lineHeight: 1.4, padding: "10px 12px", background: "#fff" }} />
        </>
      )}

      {!isRead ? (
        <button type="button" className="btn" style={{ height: 48, boxShadow: "none", gap: 8 }}
          onClick={() => start(async () => { setRead(true); await setStoicRead(day, true); })}>
          <IconCheck size={18} />Mark as read
        </button>
      ) : null}
    </section>
  );
}
