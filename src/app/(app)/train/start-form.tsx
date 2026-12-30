"use client";

import Link from "next/link";
import { PickLink } from "./pick-link";
import { useState } from "react";
import { AB_FINISHER_NAME, DEFAULT_AB_MOVES } from "@/lib/finisher";
import { useFormStatus } from "react-dom";
import { startSession } from "./actions";
import { unit, w, type Units } from "@/lib/units";
import type { Finisher } from "@/lib/data";
import { StretchSwitch } from "@/components/stretch-switch";
import { WarmupLength } from "@/components/warmup-length";
import { DEFAULT_WARMUP_MIN, WARMUPS, defaultWarmup, warmupLabel } from "@/lib/warmup";
import { Sheet } from "@/components/sheet";
import { SkipDayButton } from "./skip-day";
import { PhoneStartForm } from "@/components/phone-start";

/** Lifts shown before "Show all": enough to see the shape of the day, short enough that Start stays on screen. */
const FOLD = 3;

function StartButton({ label, disabled }: { label: string; disabled: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button className="btn" type="submit" disabled={disabled || pending} style={{ height: 56, fontSize: 18, boxShadow: "none" }}>
      {pending ? "Starting…" : label}
    </button>
  );
}

const secondary = {
  height: 48, borderRadius: 12, border: 0, background: "var(--navy-2)", color: "#fff", fontSize: 16, fontWeight: 700,
  display: "flex", alignItems: "center", justifyContent: "center", textDecoration: "none", cursor: "pointer", fontFamily: "inherit",
  padding: "0 10px", whiteSpace: "nowrap" as const, overflow: "hidden", textOverflow: "ellipsis", minWidth: 0,
};

/**
 * Train: the workout card (name, Start, Change, Skip), one line for the session extras
 * (warm-up, ab finisher, cool-down) that opens a sheet, then the lifts folded after the first few.
 */
export function StartForm({ dayId, dayName, program, eyebrow, meta, units, lifts, finishers, disabled, canChange, canSkip, backTo }: {
  dayId: string; dayName: string; program: string; eyebrow: string; meta: string; units: Units; disabled: boolean; finishers: Finisher[];
  canChange: boolean; canSkip: boolean;
  /** When a non-suggested day is picked: the next day in the rotation, to jump back to. */
  backTo: string | null;
  lifts: { key: string; position: number; name: string; plan: string; lastKg: number | null; hasLast: boolean; coach: { tone: "up" | "down"; text: string } | null }[];
}) {
  const [warmup, setWarmup] = useState(defaultWarmup(program).warmup);
  const [stretch, setStretch] = useState(defaultWarmup(program).stretch);
  const [warmupMin, setWarmupMin] = useState(DEFAULT_WARMUP_MIN);
  const [finisherOn, setFinisherOn] = useState(true);
  const [cooldown, setCooldown] = useState(true);
  const [extrasOpen, setExtrasOpen] = useState(false);
  const [all, setAll] = useState(false);
  const fin = (finishers.find((f) => f.is_default) ?? finishers[0] ?? { id: "", name: AB_FINISHER_NAME, moves: DEFAULT_AB_MOVES, is_default: true }) as Finisher;

  const warmText = warmup ? `${warmupLabel(warmup)}\u00a0·\u00a0${warmupMin}\u00a0min` : "No warm-up";
  const alsoStretch = stretch && warmup !== "stretch";
  const extras = [alsoStretch ? "stretch" : "", finisherOn ? "abs" : "", cooldown ? "cool-down" : ""].filter(Boolean);
  const extraText = extras.length ? `Then ${extras.join(", ")}` : "No extras";
  const shown = all ? lifts : lifts.slice(0, FOLD);

  return (
    <PhoneStartForm action={startSession} style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <input type="hidden" name="day_id" value={dayId} />
      <input type="hidden" name="warmup" value={warmup} />
      <input type="hidden" name="warmup_min" value={warmupMin} />
      <input type="hidden" name="finisher" value={finisherOn && fin ? fin.name : ""} />
      <input type="hidden" name="finisher_moves" value={finisherOn ? "[]" : ""} />
      {alsoStretch ? <input type="hidden" name="stretch" value="on" /> : null}
      {cooldown ? <input type="hidden" name="cooldown" value="on" /> : null}

      <section aria-label="Selected workout"
        style={{ background: "var(--navy-fill)", color: "#fff", borderRadius: 22, padding: 18, display: "flex", flexDirection: "column", gap: 14 }}>
        <div style={{ minWidth: 0 }}>
          <p className="eyebrow" style={{ color: "var(--on-navy-muted)" }}>{eyebrow}</p>
          <h2 className="feature-title" style={{ fontSize: 32, marginTop: 2, overflowWrap: "anywhere" }}>{dayName}</h2>
          <p style={{ fontSize: 16, lineHeight: 1.4, color: "var(--on-navy-muted)", marginTop: 4 }}>{meta}</p>
        </div>
        <StartButton label={disabled ? "Finish your open workout first" : `Start ${dayName}`} disabled={disabled} />
        {canChange || canSkip ? (
          <div style={{ display: "grid", gridTemplateColumns: canChange && canSkip ? "repeat(2, minmax(0,1fr))" : "minmax(0,1fr)", gap: 8 }}>
            {canChange ? <Link prefetch={false} href="/train/choose" style={secondary}>Change</Link> : null}
            {canSkip ? <SkipDayButton dayId={dayId} dayName={dayName} label="Skip today" className="" style={secondary} /> : null}
          </div>
        ) : null}
        {backTo ? (
          <PickLink pick="" prefetch={false} scroll={false} href="/train" style={{ ...secondary, background: "transparent", border: "1.5px solid rgba(255,255,255,.35)" }}>
            Back to {backTo}
          </PickLink>
        ) : null}
      </section>

      <div style={{ display: "flex", alignItems: "center", gap: 12, minHeight: 60, padding: "10px 12px 10px 16px", borderRadius: 16, background: "var(--surface)" }}>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: "block", fontSize: 17, fontWeight: 700, lineHeight: 1.3 }}>{warmText}</span>
          <span style={{ display: "block", fontSize: 16, color: "var(--muted)", lineHeight: 1.3, marginTop: 2 }}>{extraText}</span>
        </span>
        <button type="button" className="pill" onClick={() => setExtrasOpen(true)} style={{ flexShrink: 0 }}>Edit</button>
      </div>

      <section style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12 }}>
          <h2 className="sec">The lifts</h2>
          <span className="cap">Last time</span>
        </div>
        <div className="list">
          {shown.map((l) => (
            <div key={l.key} className="li">
              <div style={{ minWidth: 0, flexGrow: 1 }}>
                <p className="t" style={{ overflowWrap: "anywhere" }}>{l.name}</p>
                <p className="s">{l.plan}</p>
                {l.coach ? (
                  <p style={{ marginTop: 6, fontSize: 15, fontWeight: 700, lineHeight: 1.35, color: l.coach.tone === "up" ? "var(--good-text)" : "var(--ember-text)" }}>
                    Coach: {l.coach.text}
                  </p>
                ) : null}
              </div>
              <div className="v">
                {l.lastKg != null ? `${w(l.lastKg, units)} ${unit(units)}` : <span className="cap" style={{ fontWeight: 600 }}>{l.hasLast ? "Bodyweight" : "New"}</span>}
              </div>
            </div>
          ))}
        </div>
        {lifts.length > FOLD ? (
          <button type="button" className="pill" onClick={() => setAll((a) => !a)} aria-expanded={all} style={{ alignSelf: "flex-start", marginTop: 10 }}>
            {all ? "Show fewer" : `Show all ${lifts.length} lifts`}
          </button>
        ) : null}
      </section>

      {extrasOpen ? (
        <Sheet title="Warm-up and extras" onClose={() => setExtrasOpen(false)}>
          <p className="lab">Warm-up</p>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 8 }}>
            {WARMUPS.map((o) => {
              const on = warmup === o.v;
              return (
                <button key={o.v} type="button" aria-pressed={on} onClick={() => setWarmup(on ? "" : o.v)}
                  style={{
                    height: 50, borderRadius: 12, fontSize: 16, fontWeight: 700, cursor: "pointer", fontFamily: "inherit",
                    border: on ? "2px solid var(--rust)" : "1px solid var(--line-strong)",
                    background: on ? "var(--tint-ember)" : "var(--surface)", color: on ? "var(--ember-text)" : "var(--navy)",
                  }}>
                  {on ? "✓ " : ""}{o.l}
                </button>
              );
            })}
          </div>
          {warmup ? (
            <>
              <p className="lab">Length</p>
              <WarmupLength value={warmupMin} onChange={setWarmupMin} />
            </>
          ) : null}
          <div className="card">
            {warmup !== "stretch" ? <StretchSwitch on={stretch} onToggle={() => setStretch(!stretch)} /> : null}
            <div className="row" style={{ justifyContent: "space-between", gap: 12, padding: 16 }}>
              <div style={{ minWidth: 0 }}>
                <p className="ln">Ab finisher</p>
                <p className="cap">One move, picked for you in the workout</p>
              </div>
              <button type="button" className={`sw${finisherOn ? " on" : ""}`} aria-pressed={finisherOn} aria-label="Ab finisher" onClick={() => setFinisherOn(!finisherOn)} style={{ flexShrink: 0 }}><span /></button>
            </div>
            <div className="row" style={{ justifyContent: "space-between", gap: 12, padding: 16 }}>
              <div style={{ minWidth: 0 }}>
                <p className="ln">Cool-down · 5 min</p>
                <p className="cap">Stretch and breathing</p>
              </div>
              <button type="button" className={`sw${cooldown ? " on" : ""}`} aria-pressed={cooldown} aria-label="Cool-down" onClick={() => setCooldown(!cooldown)} style={{ flexShrink: 0 }}><span /></button>
            </div>
          </div>
          <button type="button" className="btn" onClick={() => setExtrasOpen(false)}>Done</button>
        </Sheet>
      ) : null}
    </PhoneStartForm>
  );
}
