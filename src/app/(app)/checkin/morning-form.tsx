"use client";

import { useActionState, useState, type CSSProperties } from "react";
import { SCALES, type CheckInRow, type ScaleKey } from "@/lib/mind";
import { Scale } from "../mind/checkin/checkin-form";
import { StackTicks, type TickItem } from "../mind/stack-ticks";
import { saveMorning } from "./actions";

const WAKE = [
  { v: "energetic", l: "Energetic" }, { v: "rested", l: "Rested" }, { v: "groggy", l: "Groggy" },
  { v: "tired", l: "Tired" }, { v: "exhausted", l: "Exhausted" },
];
const FLAGS = [
  { v: "interrupted", l: "Interrupted" }, { v: "woke_early", l: "Woke early" }, { v: "restless", l: "Restless" },
  { v: "nightmares", l: "Nightmares" }, { v: "good_dreams", l: "Good dreams" }, { v: "slept_through", l: "Slept through" },
];
const FRONT: ScaleKey[] = ["mood", "energy", "anxiety"];

/** Sleep, weigh-in, how you feel, supplements and habits on one screen with one Save. */
export function MorningForm({ night, today, sleep, mind, last, stack, weighDay, weighedToday, lastKg }: {
  night: string; today: string;
  sleep: { hours: number; wake_feeling: string | null; flags: string[] } | null;
  mind: CheckInRow | null; last: CheckInRow | null; stack: TickItem[];
  weighDay: boolean; weighedToday: number | null; lastKg: number | null;
}) {
  const [state, action, pending] = useActionState(saveMorning, { error: null as string | null });
  const [hours, setHours] = useState(sleep?.hours ?? 7.5);
  const [wake, setWake] = useState(sleep?.wake_feeling ?? "");
  const [flags, setFlags] = useState<string[]>(sleep?.flags ?? []);
  const [showFlags, setShowFlags] = useState((sleep?.flags ?? []).length > 0);
  // The three sliders up front start empty unless you've already checked in today; the rest carry over from last time.
  const [vals, setVals] = useState<Record<ScaleKey, number | null>>(() => Object.fromEntries(SCALES.map((s) => [
    s.k, mind ? (mind[s.k] as number | null) : FRONT.includes(s.k) ? null : last ? (last[s.k] as number | null) : null,
  ])) as Record<ScaleKey, number | null>);
  const [more, setMore] = useState(false);
  const [breath, setBreath] = useState(mind?.breathwork ?? false);
  const [journal, setJournal] = useState(mind?.journaling ?? false);
  const missing = SCALES.filter((s) => s.k !== "sex_drive" && vals[s.k] == null);
  const step = (d: number) => setHours((h) => Math.min(14, Math.max(0, Math.round((h + d) * 2) / 2)));
  const wakeBtn = (w: (typeof WAKE)[number]) => {
    const on = wake === w.v;
    return (
      <button key={w.v} type="button" aria-pressed={on} onClick={() => setWake(on ? "" : w.v)}
        style={{ minHeight: 52, borderRadius: 14, fontSize: 16, fontWeight: 700, cursor: "pointer", fontFamily: "inherit",
          background: on ? "var(--navy)" : "#fff", color: on ? "#fff" : "var(--navy)", border: on ? "1px solid var(--navy)" : "1px solid var(--line-strong)" }}>
        {w.l}
      </button>
    );
  };

  return (
    <form action={action} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <input type="hidden" name="night_of" value={night} />
      <input type="hidden" name="day" value={today} />
      <input type="hidden" name="hours" value={hours} />
      <input type="hidden" name="wake_feeling" value={wake} />
      {flags.map((f) => <input key={f} type="hidden" name="flags" value={f} />)}
      {SCALES.map((s) => (vals[s.k] != null ? <input key={s.k} type="hidden" name={s.k} value={vals[s.k]!} /> : null))}
      {breath ? <input type="hidden" name="breathwork" value="on" /> : null}
      {journal ? <input type="hidden" name="journaling" value="on" /> : null}

      <section className="card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 14 }}>
        <h2 className="sec" style={{ fontSize: 17 }}>Sleep</h2>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 24 }}>
          <button type="button" aria-label="Less sleep" onClick={() => step(-0.5)} style={round}>−</button>
          <span className="disp" style={{ fontSize: 40, minWidth: 110, textAlign: "center" }}>{hours.toFixed(1)} h</span>
          <button type="button" aria-label="More sleep" onClick={() => step(0.5)} style={round}>+</button>
        </div>
        <p style={{ textAlign: "center", fontSize: 16, fontWeight: 600, color: "var(--muted)" }}>How did you wake up?</p>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0,1fr))", gap: 8 }}>{WAKE.slice(0, 3).map(wakeBtn)}</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0,1fr))", gap: 8, padding: "0 16.5%" }}>{WAKE.slice(3).map(wakeBtn)}</div>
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
      </section>

      <section id="weigh-in" className="card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12 }}>
          <h2 className="sec" style={{ fontSize: 17 }}>Weigh-in</h2>
          <span className="cap">{weighedToday != null ? `Logged ${weighedToday} kg` : weighDay ? "Today's a weigh-in day" : "Optional today"}</span>
        </div>
        <label style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span className="sr-only">Weight in kg</span>
          <input name="weight_kg" className="fld" inputMode="decimal" placeholder={lastKg ? String(lastKg) : "Weight"} defaultValue={weighedToday ?? ""} />
          <span style={{ fontSize: 16, fontWeight: 700 }}>kg</span>
        </label>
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
                background: on ? "var(--navy)" : "#fff", color: on ? "#fff" : "var(--navy)", border: on ? "1px solid var(--navy)" : "1px solid var(--line-strong)" }}>
              {on ? "✓ " : ""}{l}
            </button>
          ))}
        </div>
      </section>

      {state.error ? <p className="err">{state.error}</p> : null}
      <div className="dock no-tabs"><div><button className="btn" type="submit" disabled={pending || missing.length > 0}>
        {pending ? "Saving…" : missing.length ? `Set ${missing.map((m) => m.l.toLowerCase()).join(", ")}` : "Save check-in"}
      </button></div></div>
    </form>
  );
}

const round: CSSProperties = {
  width: 52, height: 52, borderRadius: "50%", border: "1px solid var(--line-strong)", background: "#fff",
  fontSize: 24, fontWeight: 600, color: "var(--navy)", cursor: "pointer",
};
