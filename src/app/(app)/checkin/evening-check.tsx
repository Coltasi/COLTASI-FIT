"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { enqueue, flushMe } from "@/lib/offline/outbox";
import { useSync } from "@/lib/offline/use-sync";
import { REFLECT_EVENT, runReflects, wantReflect } from "@/lib/offline/me";
import { dayName, eveningCall, eveningOpen, eveningScore, type Evening } from "@/lib/check-call";
import { EVENING_Q, eveningDone, eveningNeedsSupport, type EveningKey, type EveningRow } from "@/lib/mind";
import { HabitAnswers, useHabitAnswers } from "../mind/habits/habit-answers";
import type { Habit } from "../mind/habits/habits-section";
import { SupportCard } from "../mind/support-card";
import { Ask, CheckShell, Choices, LAND_MS, type ChartDay } from "./check-shell";

const SHORT: Record<EveningKey, string> = { enjoyed: "Enjoy something today?", connected: "Connect with someone?", spoke_up: "Speak up for yourself?", stress: "Handle stress OK?" };
type Step = EveningKey | "habits" | "done";
export type EveningDay = { day: string; steps: number | null; trained: string | null; row: EveningRow | null };

/**
 * Evening check-in: your day first, then four questions and the habits. Every tap saves on its own.
 * Once all four are answered the Coach reads them, notes included, and his reply replaces the closing line.
 */
export function EveningCheck({ days, streak, proteinHit, habits, trainedKnown = true, tabs, other, onClose }: {
  /** Seven days, ending on the one being checked in. */
  days: EveningDay[]; streak: number; proteinHit: boolean; habits: Habit[];
  /** False when drawn from the phone, which doesn't know which days had a workout. */
  trainedKnown?: boolean; tabs?: boolean;
  /** Switches between today and yesterday. */
  other?: { label: string; go: () => void };
  onClose?: () => void;
}) {
  const router = useRouter();
  const sync = useSync();
  const today = days[days.length - 1], day = today.day;
  const hab = useHabitAnswers(habits, day);
  const steps: Step[] = [...EVENING_Q.map((q) => q.k), ...(hab.rows.length ? ["habits" as const] : [])];
  const [tapped, setTapped] = useState<Partial<EveningRow>>({});
  const waiting: Record<string, unknown> = {};
  for (const { op } of sync.items) {
    if (op.a === "evening" && op.day === day) waiting[op.field] = op.value;
    if (op.a === "eveningNote" && op.day === day) waiting[`${op.field}_note`] = op.note;
  }
  const v: EveningRow = { day, enjoyed: null, connected: null, spoke_up: null, stress: null, ...today.row, ...(waiting as Partial<EveningRow>), ...tapped };
  const [step, setStep] = useState<Step>(() => EVENING_Q.find((q) => today.row?.[q.k] == null)?.k ?? (hab.left ? "habits" : "done"));
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [coach, setCoach] = useState<string | null>(today.row?.coach_note ?? null);
  const [error, setError] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const changed = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<{ day: string; reading: boolean; note: string | null }>).detail;
      if (d.day === day && d.note) setCoach(d.note);
    };
    window.addEventListener(REFLECT_EVENT, on);
    return () => window.removeEventListener(REFLECT_EVENT, on);
  }, [day]);

  const q = EVENING_Q.find((x) => x.k === step) ?? null;
  const stop = () => { if (timer.current) clearTimeout(timer.current); timer.current = null; };
  const failed = () => setError("This phone couldn't store that. Try again.");

  /** Saves the note being typed, if it changed. */
  const saveNote = async () => {
    if (!q || !open) return true;
    const was = v[`${q.k}_note`] ?? "";
    if (text.trim() === was.trim()) return true;
    try {
      await enqueue({ a: "eveningNote", day, field: q.k, note: text });
      setTapped((t) => ({ ...t, [`${q.k}_note`]: text.trim() || null }));
      changed.current = true;
      return true;
    } catch { failed(); return false; }
  };
  /** One Coach read per change, once the four are in. */
  const reflect = () => {
    if (!changed.current) return;
    changed.current = false;
    setCoach(null);
    void wantReflect(day).then(() => runReflects());
  };
  const go = async (to: Step, complete = false) => {
    stop();
    if (!(await saveNote())) return;
    setOpen(false);
    setError(null);
    setStep(to);
    if (complete || ((to === "habits" || to === "done") && eveningDone(v))) reflect();
  };
  const after = (k: Step): Step => steps[steps.indexOf(k) + 1] ?? "done";
  const tap = (k: EveningKey, level: number) => {
    if (v[k] !== level) {
      changed.current = true;
      setTapped((t) => ({ ...t, [k]: level }));
      void enqueue({ a: "evening", day, field: k, value: level }).catch(() => { setTapped((t) => ({ ...t, [k]: null })); stop(); failed(); });
    }
    if (open) return;
    stop();
    const to = after(k), full = eveningDone({ ...v, [k]: level });
    timer.current = setTimeout(() => { void go(to, full && (to === "habits" || to === "done")); }, LAND_MS);
  };
  const close = async () => {
    if (leaving) return;
    setLeaving(true);
    stop();
    if (!(await saveNote())) { setLeaving(false); return; }
    if (eveningDone(v)) reflect();
    if (onClose) { onClose(); return; }
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- a full load on purpose: with no signal the app can't navigate without the server
    if (!(await flushMe())) { window.location.assign("/"); return; }
    router.push("/");
    router.refresh();
  };

  const support = eveningNeedsSupport(v);
  const finished = step === "done" && eveningDone(v);
  const call = finished
    ? support ? { eyebrow: dayName(day), title: "Thank you for writing that down", line: "" }
      : (() => { const c = eveningCall(day, v as Evening); return coach ? { ...c, line: coach } : c; })()
    : eveningOpen({ day, steps: today.steps, streak, trained: today.trained, proteinHit });
  const chart: ChartDay[] = days.map((d, i) => ({ day: d.day, bar: d.steps, hot: !!d.trained, dot: eveningScore(i === days.length - 1 ? v : d.row) }));
  const at = steps.indexOf(step) + 1, of = steps.length;
  const prev = at > 1 ? () => void go(steps[at - 2]) : undefined;

  return (
    <CheckShell tone="pm" call={call} days={chart} dotMax={4} small={step === "done"} tabs={tabs} onClose={() => void close()}
      room={step === "habits" || (finished && support) ? "none" : open ? "mid" : "full"}
      head={other ? <button type="button" className="ck-other" onClick={() => void saveNote().then((ok) => { if (ok) { stop(); if (eveningDone(v)) reflect(); other.go(); } })}>{other.label}</button> : null}
      say={(d) => `${dayName(d.day)}: ${d.bar != null ? `${d.bar.toLocaleString("en-US")} steps` : "no steps logged"}${d.hot ? ", trained" : ""}${d.dot != null ? `, your day ${Math.round(d.dot * 10) / 10} of 4` : ", no check-in"}`}
      keys={[{ label: "Steps", color: "bar" }, ...(trainedKnown ? [{ label: "Trained", color: "hot" as const }] : []), { label: "Your day", color: "dot" }]}
      chartLabel="Your steps and how each day went, last seven days">
      {q ? (
        <Ask key={q.k} q={SHORT[q.k]} n={at} of={of} onBack={prev}>
          <Choices label={q.q} options={q.opts.map((l, i) => ({ v: i + 1, l }))} value={v[q.k]} onPick={(n) => tap(q.k, n)} />
          {open ? (
            <>
              <textarea className="fld ck-note" rows={2} maxLength={1000} autoFocus value={text} placeholder={q.note} aria-label={q.note} onChange={(e) => setText(e.target.value)} />
              <button type="button" className="btn" disabled={v[q.k] == null} onClick={() => void go(after(q.k))}>{v[q.k] == null ? "Pick an answer above" : "Next"}</button>
            </>
          ) : (
            <button type="button" className="ghost" onClick={() => { stop(); setText(v[`${q.k}_note`] ?? ""); setOpen(true); }}>{v[`${q.k}_note`] ? "Edit note" : "Add a note"}</button>
          )}
        </Ask>
      ) : null}
      {step === "habits" ? (
        <Ask q="Habits" n={at} of={of} onBack={prev}>
          <HabitAnswers bare rows={hab.rows} day={day} error={hab.error} answer={hab.answer} />
          <button type="button" className="btn" onClick={() => void go("done")}>Finish the day</button>
        </Ask>
      ) : null}
      {step === "done" ? (
        <div className="ck-ask">
          {support ? <SupportCard /> : null}
          <button type="button" className="btn" disabled={leaving} onClick={() => void close()}>Done</button>
          <button type="button" className="ghost" onClick={() => void go("enjoyed")}>Change my answers</button>
        </div>
      ) : null}
      {error ? <p className="err" role="alert">{error}</p> : null}
    </CheckShell>
  );
}
