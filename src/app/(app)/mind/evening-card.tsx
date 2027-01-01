"use client";

import { useEffect, useRef, useState } from "react";
import { EVENING_Q, eveningDone, eveningNeedsSupport, type EveningKey, type EveningRow, type EveningWeek } from "@/lib/mind";
import { addDays, fmtDay } from "@/lib/dates";
import { enqueue } from "@/lib/offline/outbox";
import { useSync } from "@/lib/offline/use-sync";
import { REFLECT_EVENT, runReflects, wantReflect } from "@/lib/offline/me";
import { SupportCard } from "./support-card";
import { habitsLeft } from "@/lib/habits";
import { HabitAnswers, useHabitAnswers } from "./habits/habit-answers";
import type { Habit } from "./habits/habits-section";

/** Chosen answer: terracotta, same as a ticked supplement. */
const ON = { background: "var(--rust)", color: "#fff" } as const;

/**
 * Evening check-in: four questions, each a four-step answer, each with an optional note, then the day's habits.
 * Taps save on their own. Once all four are answered the Coach reads them (and the week) and replies here.
 */
function EveningCard({ day, row, week, habits, past, onSwitch }: { day: string; row: EveningRow | null; week: EveningWeek; habits: Habit[]; past?: boolean; onSwitch?: () => void }) {
  const sync = useSync();
  const hab = useHabitAnswers(habits, day);
  const base: EveningRow = row ?? { day, enjoyed: null, connected: null, spoke_up: null, stress: null };
  const [tapped, setTapped] = useState<Partial<EveningRow>>({});
  // What the page was built with, then anything still waiting on the phone, then what was just tapped.
  const waiting: Record<string, unknown> = {};
  for (const { op } of sync.items) {
    if (op.a === "evening" && op.day === day) waiting[op.field] = op.value;
    if (op.a === "eveningNote" && op.day === day) waiting[`${op.field}_note`] = op.note;
  }
  const v = { ...base, ...(waiting as Partial<EveningRow>), ...tapped };
  const [coach, setCoach] = useState<string | null>(row?.coach_note ?? null);
  const [reading, setReading] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<{ day: string; reading: boolean; note: string | null }>).detail;
      if (d.day !== day) return;
      setReading(d.reading);
      if (d.note) setCoach(d.note);
    };
    window.addEventListener(REFLECT_EVENT, on);
    return () => window.removeEventListener(REFLECT_EVENT, on);
  }, [day]);

  // The Coach re-reads a moment after the last change; with no signal, once it comes back.
  const readSoon = async () => {
    await wantReflect(day);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => { void runReflects(); }, 1500);
  };

  const tap = (k: EveningKey, level: number) => {
    const next = v[k] === level ? null : level;
    setTapped((t) => ({ ...t, [k]: next }));
    void enqueue({ a: "evening", day, field: k, value: next }).then(() => { if (eveningDone({ ...v, [k]: next })) void readSoon(); });
  };
  const note = async (k: EveningKey, text: string) => {
    setTapped((t) => ({ ...t, [`${k}_note`]: text }));
    await enqueue({ a: "eveningNote", day, field: k, note: text });
    if (eveningDone(v)) void readSoon();
  };
  const done = eveningDone(v);
  const worrying = !sync.online && eveningNeedsSupport(v);

  return (
    <section id={past ? undefined : "evening"} className="card" style={{ padding: 16, display: "grid", gap: 20, scrollMarginTop: 16 }} aria-label={past ? "Yesterday's evening check-in" : "Evening check-in"}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
        <div>
          <p className="sec">{past ? "Yesterday evening" : "Evening check-in"}</p>
          <p className="cap" style={{ fontWeight: 700, color: past ? "var(--ember-text)" : undefined }}>{past ? fmtDay(day) : `Today, ${fmtDay(day)}`}</p>
        </div>
        {done && !hab.left ? <span className="tag jade">Done</span> : null}
      </div>
      {onSwitch ? <button type="button" className="pill" onClick={onSwitch} style={{ justifySelf: "start" }}>{past ? "Back to today" : "Missed yesterday?"}</button> : null}

      {EVENING_Q.map((q) => (
        <div key={q.k} style={{ display: "grid", gap: 8 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10 }}>
            <p style={{ fontSize: 17, fontWeight: 700 }}>{past ? q.q.replace(" today?", " yesterday?") : q.q}</p>
            {week.logged ? <span className="tag neutral" style={{ flexShrink: 0 }}>{week[q.k]} / 7</span> : null}
          </div>
          <div className="segc" role="radiogroup" aria-label={q.q} style={{ gridTemplateColumns: "repeat(4, minmax(0,1fr))" }}>
            {q.opts.map((l, i) => (
              <button key={l} type="button" role="radio" aria-checked={v[q.k] === i + 1} className={v[q.k] === i + 1 ? "on" : undefined}
                style={{ ...(v[q.k] === i + 1 ? ON : {}), padding: "0 2px", lineHeight: 1.1, textAlign: "center" }} onClick={() => tap(q.k, i + 1)}>{l}</button>
            ))}
          </div>
          <Note key={`${q.k}:${row?.[`${q.k}_note`] ?? ""}`} k={q.k} prompt={q.note} initial={v[`${q.k}_note`] ?? ""} onSave={note} />
        </div>
      ))}

      {worrying ? <SupportCard /> : reading || coach ? (
        <div className="card cream" role="status" style={{ padding: "14px 16px", display: "flex", gap: 12, alignItems: "flex-start" }}>
          <div style={{ minWidth: 0 }}>
            <p style={{ fontSize: 14, fontWeight: 800, letterSpacing: ".06em", color: "var(--ember-text)" }}>COACH</p>
            <p style={{ fontSize: 17, lineHeight: 1.45, color: "var(--navy)", marginTop: 2 }}>{reading && !coach ? "Reading your check-in…" : coach}</p>
          </div>
        </div>
      ) : done ? null : (
        <p className="cap">Answer all four questions and the Coach will read them, notes included.</p>
      )}
      {done && !coach && !reading && !sync.online && !worrying ? <p className="cap">Saved on your phone. The Coach reads it once you&apos;re back online.</p> : null}

      <HabitAnswers rows={hab.rows} day={day} error={hab.error} answer={hab.answer} />
    </section>
  );
}

/** Today's evening check-in, with a way back to yesterday's if it was left unfinished. */
export function EveningSection({ day, rows, week, habits }: { day: string; rows: EveningRow[]; week: EveningWeek; habits: Habit[] }) {
  const yesterday = addDays(day, -1);
  const todayRow = rows.find((e) => e.day === day) ?? null;
  const yesterdayRow = rows.find((e) => e.day === yesterday) ?? null;
  const [showPast, setShowPast] = useState(false);
  const offer = showPast || !eveningDone(yesterdayRow) || habitsLeft(habits, yesterday) > 0;
  // Both stay mounted once opened, so switching back and forth keeps what was just tapped.
  const [opened, setOpened] = useState(false);
  return (
    <>
      <div hidden={showPast}>
        <EveningCard key={day} day={day} row={todayRow} week={week} habits={habits} onSwitch={offer ? () => { setOpened(true); setShowPast(true); } : undefined} />
      </div>
      {opened ? (
        <div hidden={!showPast}>
          <EveningCard key={yesterday} day={yesterday} row={yesterdayRow} week={week} habits={habits} past onSwitch={() => setShowPast(false)} />
        </div>
      ) : null}
    </>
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
      {state !== "idle" ? <p className="cap" style={{ color: state === "saved" ? "var(--good-text)" : undefined, fontWeight: 600 }}>{state === "saving" ? "Saving…" : "Saved"}</p> : null}
    </div>
  );
}
