"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { enqueue, flushMe } from "@/lib/offline/outbox";
import { holdWake } from "@/lib/offline/me";
import { NOTE_MAX, PAIN_LABEL, painAreasFrom } from "@/lib/check-in";
import { hm, morningCall, morningOpen, dayName, type Body } from "@/lib/check-call";
import type { Night } from "@/lib/coach-signals";
import { addDays } from "@/lib/dates";
import { needsSupport, toFive, type CheckInRow } from "@/lib/mind";
import { StackTicks, type TickItem } from "../mind/stack-ticks";
import { SupportCard } from "../mind/support-card";
import { Ask, CheckShell, Choices, LAND_MS, type ChartDay } from "./check-shell";

const WAKE = [["energetic", "Energetic"], ["rested", "Rested"], ["groggy", "Groggy"], ["tired", "Tired"], ["exhausted", "Exhausted"]].map(([v, l]) => ({ v, l }));
const BODY: { v: Body; l: string }[] = [{ v: "good", l: "All good" }, { v: "sore", l: "Sore" }, { v: "sick", l: "Sick" }, { v: "other", l: "Other" }];
const ONE_TO_FIVE = [1, 2, 3, 4, 5].map((v) => ({ v, l: String(v) }));
type Step = "wake" | "mood" | "energy" | "body" | "stack" | "done";

/**
 * Morning check-in: your night first, then one question at a time. Saved on the phone once the body question is answered.
 * Anxiety, low mood, appetite and sex drive aren't asked here: they carry over, and change on "Side effects and private notes".
 */
export function MorningCheck({ today, nights, checks, stack, tabs, onClose }: {
  today: string; nights: Night[]; checks: CheckInRow[]; stack: TickItem[]; tabs?: boolean; onClose?: () => void;
}) {
  const router = useRouter();
  const night = addDays(today, -1);
  const row = nights.find((n) => n.night_of === night) ?? null;
  const mind = checks.find((c) => c.day === today) ?? null;
  const last = mind ?? [...checks].sort((a, b) => b.day.localeCompare(a.day))[0] ?? null;
  const steps: Step[] = ["wake", "mood", "energy", "body", ...(stack.length ? ["stack" as const] : [])];

  const [step, setStep] = useState<Step>(() => (!mind ? "wake" : stack.some((i) => !i.done) ? "stack" : "done"));
  const [wake, setWake] = useState<string | null>(row?.wake_feeling ?? null);
  const [mood, setMood] = useState<number | null>(mind?.mood ?? null);
  const [energy, setEnergy] = useState<number | null>(mind?.energy ?? null);
  const [body, setBody] = useState<Body | null>(mind ? (mind.sick ? "sick" : mind.pain_areas?.length ? "sore" : mind.body_note ? "other" : "good") : null);
  const [note, setNote] = useState(() => mind?.body_note ?? (mind?.pain_areas ?? []).filter((p) => p !== "other").map((p) => PAIN_LABEL[p as keyof typeof PAIN_LABEL]).join(", "));
  const [pick, setPick] = useState(false);
  const [took, setTook] = useState(() => stack.every((i) => i.done));
  const [error, setError] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const dirty = useRef(false);
  const wakeTouched = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const go = (to: Step) => { if (timer.current) clearTimeout(timer.current); timer.current = null; setPick(false); setStep(to); };
  const next = (from: Step): Step => (from === "body" && took ? "done" : steps[steps.indexOf(from) + 1] ?? "done");
  const soon = (from: Step) => { if (timer.current) clearTimeout(timer.current); timer.current = setTimeout(() => go(next(from)), LAND_MS); };

  const depression = mind?.depression ?? last?.depression ?? 2;
  const support = needsSupport({ notes: [mind?.notes, body && body !== "good" ? note : null].filter(Boolean).join("\n") || null, depression });

  /** Saves the whole check-in, once everything it needs is answered. */
  const commit = async (b: Body | null = body) => {
    if (!dirty.current || mood == null || energy == null || !b) return true;
    const sick = b === "sick", found = b === "sore" || sick ? painAreasFrom(note, sick) : [];
    const pains = b === "sore" && !found.length ? (["other"] as typeof found) : found;
    try {
      void holdWake(night, row ? null : wake);
      await enqueue({
        a: "morning", day: today, sleep: null,
        wake: wake || wakeTouched.current ? { night, wake_feeling: wake } : null,
        mind: {
          mood, energy, depression, anxiety: last?.anxiety ?? 2, appetite: last?.appetite ?? 6, sex_drive: last?.sex_drive ?? null,
          breathwork: mind?.breathwork ?? false, journaling: mind?.journaling ?? false,
          sick, pain_areas: pains, body_note: b === "good" ? null : note.trim().slice(0, NOTE_MAX) || null,
        },
      });
      dirty.current = false;
      setError(null);
      return true;
    } catch {
      setError("This phone couldn't store that. Try again.");
      return false;
    }
  };
  const pickBody = (b: Body) => {
    dirty.current = true;
    setBody(b);
    if (timer.current) clearTimeout(timer.current);
    if (b === "good") timer.current = setTimeout(() => { void commit(b).then((ok) => { if (ok) go(next("body")); }); }, LAND_MS);
  };
  const close = async () => {
    if (leaving) return;
    setLeaving(true);
    if (timer.current) clearTimeout(timer.current);
    if (!(await commit())) { setLeaving(false); return; }
    if (onClose) { onClose(); return; }
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- a full load on purpose: with no signal the app can't navigate without the server
    if (!(await flushMe())) { window.location.assign("/"); return; }
    router.push("/");
    router.refresh();
  };
  const tookAll = async () => {
    try {
      for (const i of stack) if (!i.done) await enqueue({ a: "tick", itemId: i.id, day: today, on: true });
      setTook(true);
      go("done");
    } catch { setError("This phone couldn't store that. Try again."); }
  };

  const key = step === "energy" ? "energy" : "mood";
  const now = key === "energy" ? energy : mood;
  const days: ChartDay[] = Array.from({ length: 8 }, (_, i) => {
    const day = addDays(today, i - 7), c = checks.find((x) => x.day === day);
    const v = day === today ? now : c?.[key] ?? null;
    return { day, bar: nights.find((n) => n.night_of === addDays(day, -1))?.hours ?? null, hot: day === today, dot: v == null ? null : toFive(v) };
  });
  const call = step === "done" && mood != null && body ? morningCall({ nights, today, wake, body, mood: toFive(mood), support }) : morningOpen(nights, today);
  const at = steps.indexOf(step) + 1, of = steps.length;
  const prev = at > 1 ? () => go(steps[at - 2]) : undefined;
  const meds = stack.some((i) => i.kind === "medication"), supps = stack.some((i) => i.kind === "supplement");
  const scale = (v: number | null, set: (n: number) => void, from: Step, label: string, lo: string, hi: string) => (
    <>
      {/* Tapping the same score keeps the stored one (an older 7 stays a 7). */}
      <Choices label={label} options={ONE_TO_FIVE} value={v == null ? null : toFive(v)} onPick={(n) => { if (v == null || toFive(v) !== n) { dirty.current = true; set(n * 2); } soon(from); }} />
      <div className="ck-ends"><span>{lo}</span><span>{hi}</span></div>
    </>
  );

  return (
    <CheckShell tone="am" call={call} days={days} dotMax={5} showDots={step !== "wake"} small={step === "done"} tabs={tabs} onClose={() => void close()}
      room={(step === "body" && body && body !== "good") || (step === "stack" && pick) || (step === "done" && support) ? (support && step === "done") || (pick && stack.length > 3) ? "none" : "mid" : "full"}
      say={(d) => `${dayName(d.day)}: ${d.bar ? hm(d.bar) : "no sleep logged"}${d.dot != null && step !== "wake" ? `, ${key} ${d.dot} of 5` : ""}`}
      keys={[{ label: "Sleep", color: "bar" }, ...(step === "wake" ? [] : [{ label: key === "energy" ? "Energy" : "Mood", color: "dot" as const }])]}
      chartLabel="Your sleep and how you felt, last eight days">
      {step === "wake" ? <Ask q="How did you wake up?" n={at} of={of}><Choices label="How did you wake up?" five options={WAKE} value={wake} onPick={(v) => { dirty.current = true; wakeTouched.current = true; setWake(v); soon("wake"); }} /></Ask> : null}
      {step === "mood" ? <Ask q="How's your mood?" n={at} of={of} onBack={prev}>{scale(mood, setMood, "mood", "Mood", "Low", "Great")}</Ask> : null}
      {step === "energy" ? <Ask q="How's your energy?" n={at} of={of} onBack={prev}>{scale(energy, setEnergy, "energy", "Energy", "Drained", "Full")}</Ask> : null}
      {step === "body" ? (
        <Ask q="Anything off?" n={at} of={of} onBack={prev}>
          <Choices label="Anything off?" options={BODY} value={body} onPick={pickBody} />
          {body && body !== "good" ? (
            <>
              <textarea className="fld ck-note" rows={2} maxLength={NOTE_MAX} value={note} aria-label={body === "other" ? "What's going on?" : "What's bothering you?"} placeholder={body === "other" ? "What's going on? The Coach reads this" : "What's bothering you? Optional"} onChange={(e) => { dirty.current = true; setNote(e.target.value); }} />
              <button type="button" className="btn" disabled={body === "other" && !note.trim()} onClick={() => void commit().then((ok) => { if (ok) go(next("body")); })}>{body === "other" && !note.trim() ? "Add a few words" : "Next"}</button>
            </>
          ) : null}
        </Ask>
      ) : null}
      {step === "stack" ? (
        <Ask q={meds && supps ? "Meds and supplements" : meds ? "Medication" : "Supplements"} n={at} of={of} onBack={prev}>
          {pick ? (
            <><StackTicks items={stack} day={today} /><button type="button" className="btn" onClick={() => go("done")}>Done</button></>
          ) : (
            <div className="ck-two">
              <button type="button" className="btn" onClick={() => void tookAll()}>Took them all</button>
              <button type="button" className="ghost" onClick={() => setPick(true)}>Pick which</button>
            </div>
          )}
        </Ask>
      ) : null}
      {step === "done" ? (
        <div className="ck-ask">
          {support ? <SupportCard /> : null}
          <button type="button" className="btn" disabled={leaving} onClick={() => void close()}>Done</button>
          <button type="button" className="ghost" onClick={() => go("wake")}>Change my answers</button>
        </div>
      ) : null}
      {error ? <p className="err" role="alert">{error}</p> : null}
    </CheckShell>
  );
}
