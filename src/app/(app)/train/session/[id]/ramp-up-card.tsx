"use client";

import { isAssisted } from "@/lib/load";
import { useEffect, useState } from "react";
import { IconCheck, IconDown } from "@/components/icons";
import { unit, w, type Units } from "@/lib/units";
import { isBellLift, type SEx } from "./lift";

/**
 * Ramp-up (warm-up) sets before the first lift: about 50%, 70% and 85% of the working weight, low reps.
 * Rounded to 2 kg / 5 lb steps. Not logged as working sets.
 */
function rampSets(kg: number, units: Units): { w: string; reps: string }[] {
  const step = units === "imperial" ? 5 : 2;
  const shown = Number(w(kg, units));
  return [[0.5, "8–10"], [0.7, "5"], [0.85, "2–3"]].map(([pct, reps]) => {
    const v = Math.max(step, Math.round((shown * (pct as number)) / step) * step);
    return { w: String(v), reps: reps as string };
  });
}

const rampKg = (ex: SEx) => ex.coach?.kg ?? ex.last?.sets[0]?.weight_kg ?? ex.last?.top ?? null;
/** Timed holds (e.g. Dead Hang, "3 × 20–40 s") never get a ramp-up. */
const isTimed = (ex: SEx) => /\d\s*(s|sec|secs|seconds)\b/i.test(ex.plan);

/** Lifts you can ramp up for: weighted lifts in today's workout (no skill blocks, bells, timed holds or bodyweight). */
export function rampCandidates(exs: SEx[]): SEx[] {
  return exs.filter((e) => !e.skill && !e.skipped && !isBellLift(e.name) && !isAssisted(e.name) && !isTimed(e) && !(e.last && rampKg(e) == null));
}

type RampState = { liftId: string | null; ticks: boolean[]; /** Not ramping up in this workout. */ skipped?: boolean };
const rampKey = (sessionId: string) => `coltasi-ramp-${sessionId}`;
function loadRamp(sessionId: string): RampState {
  try {
    const raw = localStorage.getItem(rampKey(sessionId));
    if (raw) { const v = JSON.parse(raw); if (v && Array.isArray(v.ticks)) return v; }
  } catch { /* storage unavailable */ }
  return { liftId: null, ticks: [false, false, false] };
}

/**
 * Ramp-up as its own block in the workout. Pick the lift you're starting with (rows, bench, whatever),
 * then tick off three light sets built from that lift's last weight. Folds away when all are ticked.
 * Skipping it is for this workout only, and can be undone.
 */
export function RampUpCard({ sessionId, choices, units, onPick }: { sessionId: string; choices: SEx[]; units: Units; onPick: (id: string) => void }) {
  const [st, setSt] = useState<RampState>({ liftId: null, ticks: [false, false, false] });
  const [loaded, setLoaded] = useState(false);
  const [open, setOpen] = useState(true);
  useEffect(() => {
    const v = loadRamp(sessionId);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read once from browser storage after mount
    setSt(v); setOpen(!v.ticks.every(Boolean)); setLoaded(true);
    // Coming back before anything is logged: the ramp lift is still the one underneath.
    if (!v.skipped && v.liftId && choices.some((c) => c.id === v.liftId) && !choices.some((c) => c.sets.some((z) => z.done))) onPick(v.liftId);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the workout opens
  }, [sessionId]);
  const save = (next: RampState) => {
    setSt(next);
    try { localStorage.setItem(rampKey(sessionId), JSON.stringify(next)); } catch { /* storage unavailable */ }
  };
  const lift = choices.find((c) => c.id === st.liftId) ?? null;
  const rows = lift ? rampRows(lift, units) : [];
  const done = lift ? st.ticks.slice(0, rows.length).filter(Boolean).length : 0;
  const all = !!lift && done === rows.length;
  const pick = (id: string) => { save({ liftId: id, ticks: [false, false, false] }); onPick(id); };
  const tick = (i: number) => {
    const ticks = st.ticks.map((v, j) => (j === i ? !v : v));
    save({ ...st, ticks });
    if (ticks.slice(0, rows.length).every(Boolean)) setOpen(false);
  };
  if (!loaded) return null;

  if (st.skipped) return (
    <div className="card" style={{ padding: "8px 16px", minHeight: 60, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
      <span style={{ fontSize: 17, fontWeight: 600, color: "var(--muted)" }}>Ramp up skipped</span>
      <button type="button" className="pill" onClick={() => save({ ...st, skipped: false })}>Undo</button>
    </div>
  );

  return (
    <div className="card" style={{ padding: "4px 16px", background: "var(--tint-ember-soft)" }}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}
        style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, width: "100%", minHeight: 60, background: "none", border: 0, padding: 0, cursor: "pointer", font: "inherit", textAlign: "left" }}>
        <span style={{ display: "flex", flexDirection: "column" }}>
          <span style={{ fontSize: 19, fontWeight: 700, color: "var(--ember-text)" }}>Ramp up</span>
          {lift ? <span style={{ fontSize: 16, fontWeight: 600, color: "var(--navy)" }}>{lift.name}</span> : null}
        </span>
        <span style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 16, fontWeight: 600, color: all ? "var(--good-text)" : "var(--muted)" }}>
          {!lift ? "Pick a lift" : all ? "Done" : `${done} of ${rows.length} done`}
          <IconDown style={{ color: "var(--ember-text)", transition: "transform .15s", transform: open ? "rotate(180deg)" : "none" }} />
        </span>
      </button>
      {open ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 12, paddingBottom: 16 }}>
          {!lift ? (
            <>
              <p style={{ fontSize: 17, fontWeight: 600, color: "var(--navy)", margin: 0 }}>Which lift are you starting with?</p>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
                {choices.map((c) => (
                  <button key={c.id} type="button" className="btn2" onClick={() => pick(c.id)}
                    style={{ minHeight: 48, padding: "0 16px", fontSize: 16 }}>{c.name}</button>
                ))}
              </div>
            </>
          ) : (
            <>
              {rows.map((r, i) => {
                const on = !!st.ticks[i];
                return (
                  <div key={r + i} style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) 44px", gap: 10, alignItems: "center" }}>
                    <span style={{ fontSize: 17, fontWeight: 600, color: on ? "var(--muted)" : "var(--navy)" }}>{r}</span>
                    <button type="button" className={`chk${on ? " on" : ""}`} aria-pressed={on} aria-label={`Ramp-up ${i + 1}, ${r}, done`} onClick={() => tick(i)}>
                      {on ? <IconCheck size={18} /> : null}
                    </button>
                  </div>
                );
              })}
              <p className="cap" style={{ margin: 0 }}>Light and easy. Not logged.</p>
            </>
          )}
          <div style={{ display: "flex", gap: 10 }}>
            {lift ? <button type="button" className="pill" onClick={() => save({ liftId: null, ticks: [false, false, false] })}>Change lift</button> : null}
            {all ? null : <button type="button" className="pill" onClick={() => save({ ...st, skipped: true })}>Skip ramp-up</button>}
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** Ramp-up sets as tick rows, e.g. "20 kg × 8–10". Light weight, nothing saved. */
function rampRows(ex: SEx, units: Units): string[] {
  const kg = rampKg(ex);
  if (kg == null) return ["light × 8–10", "medium × 5", "heavier × 2–3"];
  return rampSets(kg, units).map((r) => `${r.w} ${unit(units)} × ${r.reps}`);
}
