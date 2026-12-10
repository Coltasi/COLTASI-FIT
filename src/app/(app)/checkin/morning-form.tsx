"use client";

import { useState, type CSSProperties, type FormEvent } from "react";
import { SCALES, type CheckInRow, type ScaleKey } from "@/lib/mind";
import { Scale } from "../mind/checkin/checkin-form";
import { StackTicks, type TickItem } from "../mind/stack-ticks";
import { useSave } from "@/lib/offline/use-save";
import { holdWake } from "@/lib/offline/me";
import { needsSupport } from "@/lib/mind";
import { PAIN_AREAS, PAIN_LABEL, NOTE_MAX } from "@/lib/check-in";

const WAKE = [
  { v: "energetic", l: "Energetic", c: "var(--jade)", t: "var(--tint-jade)" },
  { v: "rested", l: "Rested", c: "var(--kingfisher)", t: "var(--tint-blue)" },
  { v: "groggy", l: "Groggy", c: "var(--muted)", t: "var(--tint-neutral)" },
  { v: "tired", l: "Tired", c: "var(--ember)", t: "var(--tint-ember)" },
  { v: "exhausted", l: "Exhausted", c: "var(--crimson)", t: "var(--tint-crimson)" },
];
const FLAGS = [
  { v: "interrupted", l: "Interrupted" }, { v: "woke_early", l: "Woke early" }, { v: "restless", l: "Restless" },
  { v: "nightmares", l: "Nightmares" }, { v: "good_dreams", l: "Good dreams" }, { v: "slept_through", l: "Slept through" },
];
const FRONT: ScaleKey[] = ["mood", "energy", "anxiety"];

/** How you feel, body, supplements and habits on one screen with one Save. Sleep sits last and is optional (Garmin logs it). */
export function MorningForm({ night, today, sleep, mind, last, stack, offline = false, onDone, dock = "dock no-tabs" }: {
  night: string; today: string;
  sleep: { hours: number; wake_feeling: string | null; flags: string[]; source: string | null } | null;
  mind: CheckInRow | null; last: CheckInRow | null; stack: TickItem[];
  /** Drawn from the phone: it may not know Garmin's night yet. */
  offline?: boolean;
  onDone?: (support: boolean) => void;
  dock?: string;
}) {
  const { save, pending, error } = useSave(onDone);
  const [sleepOpen, setSleepOpen] = useState(false);
  const [hours, setHours] = useState(sleep?.hours ?? 7.5);
  const [wake, setWake] = useState(sleep?.wake_feeling ?? "");
  // Wake-up is saved onto last night's sleep. If Garmin hasn't synced the night yet, open Sleep so hours go in with it.
  // With no signal, "no night yet" can't be trusted, so don't open the hours (7.5 would overwrite Garmin's real night).
  const [wakeTouched, setWakeTouched] = useState(false);
  const pickWake = (v: string) => { setWake(v); setWakeTouched(true); if (v && !sleep && !offline && navigator.onLine !== false) setSleepOpen(true); };
  const [flags, setFlags] = useState<string[]>(sleep?.flags ?? []);
  const [showFlags, setShowFlags] = useState((sleep?.flags ?? []).length > 0);
  // The three sliders up front start empty unless you've already checked in today; the rest carry over from last time.
  const [vals, setVals] = useState<Record<ScaleKey, number | null>>(() => Object.fromEntries(SCALES.map((s) => [
    s.k, mind ? (mind[s.k] as number | null) : FRONT.includes(s.k) ? null : last ? (last[s.k] as number | null) : null,
  ])) as Record<ScaleKey, number | null>);
  const [more, setMore] = useState(false);
  const [breath, setBreath] = useState(mind?.breathwork ?? false);
  const [journal, setJournal] = useState(mind?.journaling ?? false);
  // Body: only today's answers, never carried over from a previous day.
  const [sick, setSick] = useState(mind?.sick ?? false);
  const [pains, setPains] = useState<string[]>(mind?.pain_areas ?? []);
  const [noPain, setNoPain] = useState(false);
  const togglePain = (p: string) => { setNoPain(false); setPains((xs) => (xs.includes(p) ? xs.filter((x) => x !== p) : [...xs, p])); };
  const painNames = pains.filter((p) => p !== "other").map((p) => PAIN_LABEL[p as keyof typeof PAIN_LABEL].toLowerCase());
  const coachLine = sick
    ? `Rest today, or keep it very light. Your next session runs lighter${painNames.length ? `, and go easy on anything that loads your ${painNames.join(" or ")}` : ""}. Missed days this week won't count against you.`
    : pains.length
      ? `Train if you feel up to it, but go easy on anything that loads your ${painNames.length ? painNames.join(" or ") : "sore spot"}. If it keeps coming back, get it checked.`
      : null;
  const missing = SCALES.filter((s) => s.k !== "sex_drive" && vals[s.k] == null);
  const step = (d: number) => setHours((h) => Math.min(14, Math.max(0, Math.round((h + d) * 2) / 2)));
  // Wake-up tiles: tinted when idle, solid in their own colour when picked.
  const wakeBtn = (w: (typeof WAKE)[number]) => {
    const on = wake === w.v;
    return (
      <button key={w.v} type="button" aria-pressed={on} onClick={() => pickWake(on ? "" : w.v)}
        style={{ minHeight: 60, borderRadius: 16, cursor: "pointer", fontFamily: "inherit", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 4,
          background: on ? w.c : w.t, color: on ? "#fff" : "var(--navy)", border: on ? `2px solid ${w.c}` : "2px solid transparent",
          boxShadow: on ? "0 4px 12px rgba(21,50,97,.18)" : "none", transform: on ? "translateY(-1px)" : "none", transition: "background .15s, transform .15s" }}>
        <span style={{ fontSize: 16, fontWeight: 700 }}>{w.l}</span>
      </button>
    );
  };

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (missing.length) return;
    const note = String(new FormData(e.currentTarget).get("body_note") ?? "").trim() || null;
    const row = {
      mood: vals.mood!, energy: vals.energy!, anxiety: vals.anxiety!, depression: vals.depression!, appetite: vals.appetite!, sex_drive: vals.sex_drive,
      breathwork: breath, journaling: journal, sick, pain_areas: pains, body_note: sick || pains.length ? note : null,
    };
    const support = needsSupport({ notes: mind?.notes ?? null, depression: row.depression });
    // Hours left to Garmin: hold the wake-up answer in case the night isn't there yet.
    void holdWake(night, !sleepOpen && !sleep ? wake || null : null);
    void save({
      a: "morning", day: today, mind: row,
      sleep: sleepOpen ? { night, hours, wake_feeling: wake || null, flags } : null,
      wake: !sleepOpen && (wake || wakeTouched) ? { night, wake_feeling: wake || null } : null,
    }, support ? "/mind?support=1" : "/?checked=1", support ? "/log/live?view=mind&support=1" : "/log/live?view=mind", support);
  };

  return (
    <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 16 }}>

      <section className="card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
        <h2 className="sec" style={{ fontSize: 17 }}>How did you wake up?</h2>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0,1fr))", gap: 8 }}>{WAKE.slice(0, 3).map(wakeBtn)}</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0,1fr))", gap: 8 }}>{WAKE.slice(3).map(wakeBtn)}</div>
        {offline && !sleep && wake && !sleepOpen ? <p className="cap">Saved onto Garmin&apos;s night once it arrives. To add hours yourself, open Sleep below.</p> : null}
      </section>

      <section className="card" style={{ padding: "14px 16px", display: "flex", flexDirection: "column", gap: 6 }}>
        <h2 className="sec" style={{ fontSize: 17 }}>How you feel</h2>
        {SCALES.filter((s) => FRONT.includes(s.k)).map((s) => (
          <Scale key={s.k} k={s.k} label={s.l} lo={s.lo} hi={s.hi} value={vals[s.k]} onChange={(v) => setVals((x) => ({ ...x, [s.k]: v }))} />
        ))}
        <button type="button" className="ghost" onClick={() => setMore(!more)} aria-expanded={more} style={{ marginTop: 6 }}>
          {more ? "Less" : "More: low mood, appetite, sex drive"}
        </button>
        {more ? SCALES.filter((s) => !FRONT.includes(s.k)).map((s) => (
          <Scale key={s.k} k={s.k} label={s.l} lo={s.lo} hi={s.hi} value={vals[s.k]} onChange={(v) => setVals((x) => ({ ...x, [s.k]: v }))} />
        )) : <p className="cap" style={{ textAlign: "center" }}>These carry over from your last check-in unless you change them.</p>}
      </section>

      <section className="card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
        <h2 className="sec" style={{ fontSize: 17 }}>Body</h2>
        <button type="button" role="switch" aria-checked={sick} onClick={() => setSick(!sick)}
          style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, minHeight: 56, padding: "0 16px", borderRadius: 14, border: "1px solid var(--line-strong)", background: "var(--surface)", fontSize: 17, fontWeight: 700, color: "var(--navy)", cursor: "pointer", fontFamily: "inherit" }}>
          <span>Feeling sick</span>
          <span aria-hidden style={{ width: 50, height: 30, borderRadius: 15, background: sick ? "var(--rust)" : "var(--toggle-off)", position: "relative", flexShrink: 0, transition: "background .15s" }}>
            <span style={{ position: "absolute", top: 3, left: sick ? 23 : 3, width: 24, height: 24, borderRadius: "50%", background: "#fff", transition: "left .15s" }} />
          </span>
        </button>
        <p style={{ fontSize: 16, fontWeight: 700, color: "var(--navy)", marginTop: 4 }}>Anything hurting?</p>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          <button type="button" aria-pressed={noPain && !pains.length} onClick={() => { setPains([]); setNoPain(true); }} style={painChip(noPain && !pains.length)}>None</button>
          {PAIN_AREAS.map((p) => <button key={p} type="button" aria-pressed={pains.includes(p)} onClick={() => togglePain(p)} style={painChip(pains.includes(p))}>{PAIN_LABEL[p]}</button>)}
        </div>
        {sick || pains.length ? (
          <>
            <textarea name="body_note" className="fld" maxLength={NOTE_MAX} defaultValue={mind?.body_note ?? ""} placeholder="Note (optional): sinus flare, day 2" aria-label="Note for the Coach" />
            <div style={{ background: "var(--navy-fill)", color: "#fff", borderRadius: 14, padding: "14px 16px", fontSize: 16, lineHeight: 1.45 }}>
              <span style={{ fontWeight: 800 }}>Coach: </span>{coachLine}
            </div>
          </>
        ) : null}
      </section>

      {stack.length ? (
        <section className="card" style={{ padding: "14px 16px", display: "flex", flexDirection: "column", gap: 4 }}>
          <h2 className="sec" style={{ fontSize: 17 }}>Supplements</h2>
          <StackTicks items={stack} day={today} />
        </section>
      ) : null}

      <section className="card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
        <h2 className="sec" style={{ fontSize: 17 }}>Did you…</h2>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0,1fr))", gap: 8 }}>
          {([["Breathwork", breath, setBreath], ["Journal", journal, setJournal]] as const).map(([l, on, set]) => (
            <button key={l} type="button" aria-pressed={on} onClick={() => set(!on)}
              style={{ minHeight: 52, borderRadius: 14, fontSize: 16, fontWeight: 700, cursor: "pointer", fontFamily: "inherit",
                background: on ? "var(--navy-fill)" : "var(--surface)", color: on ? "#fff" : "var(--navy)", border: on ? "1px solid var(--navy-fill)" : "1px solid var(--line-strong)" }}>
              {on ? "✓ " : ""}{l}
            </button>
          ))}
        </div>
      </section>

      {/* Sleep is optional: Garmin logs the hours. Open this only to log or correct it yourself. */}
      <section className="card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 14 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <div>
            <h2 className="sec" style={{ fontSize: 17 }}>Sleep</h2>
            <p style={{ fontSize: 16, color: "var(--muted)", marginTop: 2 }}>{sleep ? `${sleep.hours.toFixed(1)} h${sleep.source === "garmin" ? " from Garmin" : ", logged by you"}` : "Nothing logged yet"}</p>
          </div>
          <button type="button" className="pill" onClick={() => setSleepOpen(!sleepOpen)} aria-expanded={sleepOpen}>{sleepOpen ? "Cancel" : sleep ? "Edit" : "Log sleep"}</button>
        </div>
        {sleepOpen ? <>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 24 }}>
          <button type="button" aria-label="Less sleep" onClick={() => step(-0.5)} style={round}>−</button>
          <span className="disp" style={{ fontSize: 40, minWidth: 110, textAlign: "center" }}>{hours.toFixed(1)} h</span>
          <button type="button" aria-label="More sleep" onClick={() => step(0.5)} style={round}>+</button>
        </div>
        <button type="button" className="pill" style={{ alignSelf: "center" }} onClick={() => setShowFlags(!showFlags)} aria-expanded={showFlags}>
          {showFlags ? "Hide" : "Anything unusual?"}
        </button>
        {showFlags ? (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, justifyContent: "center" }}>
            {FLAGS.map((f) => {
              const on = flags.includes(f.v);
              return <button key={f.v} type="button" aria-pressed={on} className={`chip${on ? " on" : ""}`} onClick={() => setFlags(on ? flags.filter((x) => x !== f.v) : [...flags, f.v])}>{f.l}</button>;
            })}
          </div>
        ) : null}
        </> : null}
      </section>

      {error ? <p className="err">{error}</p> : null}
      <div className={dock}><div><button className="btn" type="submit" disabled={pending || missing.length > 0}>
        {pending ? "Saving…" : missing.length ? `Set ${missing.map((m) => m.l.toLowerCase()).join(", ")}` : "Save check-in"}
      </button></div></div>
    </form>
  );
}

const painChip = (on: boolean): CSSProperties => ({
  minHeight: 44, padding: "0 14px", borderRadius: 12, fontSize: 16, fontWeight: 700, cursor: "pointer", fontFamily: "inherit",
  background: on ? "var(--rust)" : "var(--surface)", color: on ? "#fff" : "var(--navy)", border: on ? "1.5px solid var(--rust)" : "1.5px solid var(--line-strong)",
});

const round: CSSProperties = {
  width: 52, height: 52, borderRadius: "50%", border: "1px solid var(--line-strong)", background: "var(--surface)",
  fontSize: 24, fontWeight: 600, color: "var(--navy)", cursor: "pointer",
};
