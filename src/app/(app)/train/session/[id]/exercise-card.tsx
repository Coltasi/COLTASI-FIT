"use client";

import { isAssisted } from "@/lib/load";
import Link from "next/link";
import { useMemo, useState, type CSSProperties } from "react";
import { IconCheck } from "@/components/icons";
import { fmtShort } from "@/lib/dates";
import { enqueue, uuid } from "@/lib/offline/outbox";
import { useSync } from "@/lib/offline/use-sync";
import { FINISHER_CUE, PRIMER_CUE, type Role } from "@/lib/placement";
import { GRIND_CUE, SET_EFFORT_LABEL, type SetEffort } from "@/lib/set-effort";
import { toKg, unit, w, type Units } from "@/lib/units";
import { EFFORT_LOOK, EffortTick, NEXT_EFFORT, QueuedBadge } from "./effort-tick";
import { BELLS_KG, beat, isBellLift, isRepsOnly, type SEx, type SSet } from "./lift";
import { AddedTag } from "./parts";

const actBtn: CSSProperties = { flex: 1, minWidth: 0, height: 48, padding: "0 8px", fontSize: 16, borderRadius: 12, textDecoration: "none", whiteSpace: "nowrap" };

export function ExerciseCard({ ex, units, sessionId, role, lastHeavyName, onMoveAfter, onSwap, onSkip, onPatch, onPress, onAddSet, onRemoveSet }: {
  ex: SEx; units: Units; sessionId: string;
  /** Balance work's place in today's order (Bosu, Turkish Get-Up). */
  role: Role; lastHeavyName: string | null; onMoveAfter?: () => void;
  onSwap: () => void;
  onSkip: () => void;
  onPatch: (exId: string, setId: string, patch: Partial<SSet>) => void;
  /** A finger went down on a set button: hold off moving to the next lift. */
  onPress: () => void;
  onAddSet: (s: SSet) => void;
  onRemoveSet: (setId: string) => void;
}) {
  const [vals, setVals] = useState<Record<string, { w: string; r: string }>>(() =>
    Object.fromEntries(ex.sets.map((s) => [s.id, { w: s.weight_kg == null ? "" : w(s.weight_kg, units), r: s.reps == null ? "" : String(s.reps) }])),
  );
  const { pendingSets } = useSync();
  const [flash, setFlash] = useState<string | null>(null);
  const current = ex.sets.find((s) => !s.done)?.id;
  /** Primers (and skill blocks) aren't meant to be hard, so they get a plain tick. */
  const rates = !ex.skill && role !== "primer";
  const bells = !ex.skill && isBellLift(ex.name);
  const repsOnly = !ex.skill && isRepsOnly(ex.name);
  const lastFor = (s: SSet) => ex.last?.sets[s.set_no - 1];
  const logged = ex.sets.some((s) => s.done);

  const placeholder = useMemo(() => {
    return (s: SSet) => {
      const prevSet = ex.sets.filter((z) => z.set_no < s.set_no && z.done).at(-1);
      const lastSame = ex.last?.sets[s.set_no - 1] ?? ex.last?.sets.at(-1);
      const coachKg = s.set_no === 1 && ex.coach?.kg != null ? ex.coach.kg : null;
      const kg = coachKg ?? prevSet?.weight_kg ?? lastSame?.weight_kg ?? ex.last?.top ?? null;
      const reps = lastSame?.reps ?? prevSet?.reps ?? null;
      return { w: kg == null ? "" : w(kg, units), r: reps == null ? "" : String(reps) };
    };
  }, [ex.sets, ex.last, ex.coach, units]);

  function toggle(s: SSet) {
    const v = vals[s.id] ?? { w: "", r: "" };
    const ph = placeholder(s);
    const wStr = v.w || ph.w;
    const rStr = v.r || ph.r;
    const kg = wStr && !repsOnly ? toKg(Number(wStr), units) : null;
    const reps = rStr ? Number(rStr) : null;
    const done = !s.done;
    if (done) setVals({ ...vals, [s.id]: { w: wStr, r: rStr } });
    if (done && beat(kg, reps, lastFor(s), units, isAssisted(ex.name))) { setFlash(s.id); setTimeout(() => setFlash((f) => (f === s.id ? null : f)), 1400); }
    onPatch(ex.id, s.id, { done, weight_kg: kg, reps, ...(done ? {} : { effort: null }) });
    void enqueue({ a: "set", sessionId, setId: s.id, kg, reps, done, at: new Date().toISOString() });
  }

  function rate(s: SSet, effort: SetEffort | null) {
    onPatch(ex.id, s.id, { effort });
    void enqueue({ a: "effort", sessionId, setId: s.id, effort });
  }

  const fld = (active: boolean, done: boolean): CSSProperties => ({
    width: "100%", height: 44, borderRadius: 10, textAlign: "center", fontWeight: 700, fontSize: 17, fontVariantNumeric: "tabular-nums",
    border: `1px solid ${active ? "var(--ember)" : done ? "var(--line)" : "var(--line-strong)"}`,
    background: done ? "var(--surface)" : "var(--field)", color: done ? "var(--muted)" : "var(--navy)",
  });

  return (
    <div className="card" style={{ padding: 16, border: "2px solid var(--ember)" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
        <h2 className="disp" style={{ fontSize: 22 }}>{ex.name}</h2>
        {ex.coach ? <span className={`tag ${ex.coach.tone === "up" ? "blue" : "ember"}`} title="Coach's call for today">{ex.coach.text}</span> : null}
      </div>
      <p className="cap" style={{ marginTop: 2 }}>{ex.plan}</p>
      {role === "misplaced" ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 12, background: "var(--tint-ember)", border: "1.5px solid var(--ember)", borderRadius: 14, padding: "12px 14px" }}>
          <p style={{ fontSize: 17, fontWeight: 600, color: "var(--rust)", margin: 0 }}>
            Loaded Bosu work tires the stabilisers your heavy lifts need. Do it after {lastHeavyName ?? "your heavy lifts"}.
          </p>
          {onMoveAfter ? <button type="button" className="btn2" onClick={onMoveAfter} style={{ height: 48, fontSize: 16 }}>Move after {lastHeavyName}</button> : null}
        </div>
      ) : ex.skill ? null : (
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 12, borderRadius: 14, padding: "12px 14px",
          background: role === "primer" ? "var(--tint-blue)" : "var(--tint-ember)", color: role === "primer" ? "var(--kingfisher-text)" : "var(--rust)" }}>
          <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M13 2L4 14h7l-1 8 9-12h-7z" /></svg>
          <span style={{ fontSize: 17, fontWeight: 600 }}>{role === "primer" ? PRIMER_CUE : role === "finisher" ? FINISHER_CUE : GRIND_CUE}</span>
        </div>
      )}
      <div style={{ display: "flex", gap: 10, marginTop: 12 }}>
        {logged || ex.skill ? null : <button type="button" className="btn2" onClick={onSwap} style={actBtn}>Swap</button>}
        {logged ? null : <button type="button" className="btn2" onClick={onSkip} style={actBtn}>Skip</button>}
        <Link prefetch={false} href={`/train/library/${ex.exerciseId}?from=${sessionId}`} className="btn2" style={actBtn}>How to</Link>
      </div>
      {ex.skill ? <p style={{ marginTop: 6 }}><span className="tag cream">Skill · warm-up</span></p> : null}
      {ex.added ? <p style={{ marginTop: 8 }}><AddedTag /></p> : null}
      {ex.subFor && ex.subFor !== ex.name ? <p style={{ marginTop: 8 }}><span className="tag ember">Swapped in for {ex.subFor}</span></p> : null}
      {ex.last ? (
        <p className="cap" style={{ marginTop: 4 }}>
          Last time <span style={{ color: "var(--navy)", fontWeight: 600 }}>
            {ex.last.top != null ? `${w(ex.last.top, units)} ${unit(units)} × ` : ""}{ex.last.sets.map((s) => s.reps ?? "?").join(", ")}
          </span> · {fmtShort(ex.last.date)}
        </p>
      ) : <p className="cap" style={{ marginTop: 4 }}>First time logging this one.</p>}

      <div style={{ display: "grid", gridTemplateColumns: "32px minmax(0,1fr) minmax(0,1fr) 44px", gap: 8, alignItems: "center", margin: "14px 0 6px" }}>
        <span className="lab" style={{ fontSize: 15 }}>Set</span>
        <span className="lab" style={{ fontSize: 15, textAlign: "center" }}>{ex.skill ? "" : repsOnly ? "Weight" : isAssisted(ex.name) ? `Help ${unit(units)}` : unit(units)}</span>
        <span className="lab" style={{ fontSize: 15, textAlign: "center" }}>{ex.skill ? "Secs held" : "Reps"}</span>
        <span />
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {ex.sets.map((s) => {
          const v = vals[s.id] ?? { w: "", r: "" };
          const ph = placeholder(s);
          const active = s.id === current;
          const won = s.done ? beat(s.weight_kg, s.reps, lastFor(s), units, isAssisted(ex.name)) : null;
          return (
            <div key={s.id} className={flash === s.id ? "beat-flash" : undefined} style={{ display: "grid", gridTemplateColumns: "32px minmax(0,1fr) minmax(0,1fr) 44px", gap: 8, alignItems: "center", position: "relative", borderRadius: 12 }}>
              <span className="num" style={{ color: active ? "var(--rust)" : "var(--muted)" }}>{s.set_no}</span>
              {won ? <span className="beat-badge" aria-label={`Beat last time by ${won}`}>{won}</span> : null}
              {ex.skill ? <span /> : repsOnly ? (
                <span className="num" style={{ textAlign: "center", color: s.done ? "var(--muted)" : "var(--navy)" }}>BW</span>
              ) : (
                <label><span className="sr-only">Set {s.set_no} weight in {unit(units)}</span>
                  <input inputMode="decimal" value={v.w} placeholder={ph.w} style={fld(active, s.done)}
                    onChange={(e) => setVals({ ...vals, [s.id]: { ...v, w: e.target.value.replace(",", ".") } })} />
                </label>
              )}
              <label><span className="sr-only">Set {s.set_no} {ex.skill ? "seconds held" : "reps"}</span>
                <input inputMode="numeric" value={v.r} placeholder={ph.r} style={fld(active, s.done)}
                  onChange={(e) => setVals({ ...vals, [s.id]: { ...v, r: e.target.value.replace(/\D/g, "") } })} />
              </label>
              {rates ? (
                <EffortTick set={s} queued={pendingSets.has(s.id)} onPress={onPress} onUntick={() => toggle(s)}
                  onTap={() => (s.done ? rate(s, NEXT_EFFORT[s.effort ?? "none"]) : toggle(s))} />
              ) : (
                <button type="button" className={`chk${s.done ? " on" : ""}`} aria-pressed={s.done} aria-label={`Set ${s.set_no} done${pendingSets.has(s.id) ? ", waiting to sync" : ""}`} onClick={() => toggle(s)} style={{ position: "relative" }}>
                  {s.done ? <IconCheck size={18} /> : null}
                  {pendingSets.has(s.id) ? <QueuedBadge /> : null}
                </button>
              )}
              {rates && s.done && s.effort ? (
                <span aria-hidden="true" style={{ gridColumn: 4, marginTop: -6, fontSize: 15, lineHeight: "16px", fontWeight: 700, textAlign: "center", color: EFFORT_LOOK[s.effort].word }}>{SET_EFFORT_LABEL[s.effort]}</span>
              ) : null}
            </div>
          );
        })}
      </div>
      {bells && current ? (
        <div style={{ marginTop: 12 }}>
          <p className="cap" style={{ marginBottom: 6 }}>Tap a bell for set {ex.sets.find((z) => z.id === current)?.set_no}</p>
          <div role="group" aria-label="Your kettlebells" style={{ display: "grid", gridTemplateColumns: "repeat(6, minmax(0,1fr))", gap: 6 }}>
            {BELLS_KG.map((kg) => {
              const v = vals[current] ?? { w: "", r: "" };
              const shown = w(kg, units);
              const on = (v.w || placeholder(ex.sets.find((z) => z.id === current)!).w) === shown;
              return (
                <button key={kg} type="button" aria-pressed={on}
                  onClick={() => setVals({ ...vals, [current]: { ...v, w: shown } })}
                  style={{ height: 40, borderRadius: 10, border: `1.5px solid ${on ? "var(--navy-fill)" : "var(--line-strong)"}`, background: on ? "var(--navy-fill)" : "var(--surface)",
                    color: on ? "#fff" : "var(--navy)", fontWeight: 700, fontSize: 15, cursor: "pointer", fontFamily: "inherit", padding: 0 }}>
                  {kg}
                </button>
              );
            })}
          </div>
          {units === "imperial" ? <p className="cap" style={{ marginTop: 4, fontSize: 15 }}>Bells are kg. The set saves as {unit(units)}.</p> : null}
        </div>
      ) : null}
      <div style={{ display: "flex", gap: 10, marginTop: 12 }}>
        <button type="button" className="btn2" style={{ flex: 1 }}
          onClick={() => {
            const s = { id: uuid(), set_no: Math.max(0, ...ex.sets.map((z) => z.set_no)) + 1 };
            onAddSet({ ...s, weight_kg: null, reps: null, done: false });
            setVals((p) => ({ ...p, [s.id]: { w: "", r: "" } }));
            void enqueue({ a: "addSet", sessionId, seId: ex.id, setId: s.id, setNo: s.set_no });
          }}>
          + Add set
        </button>
        <button type="button" className="btn2" style={{ flex: 1 }} disabled={ex.sets.length <= 1}
          onClick={() => {
            const last = ex.sets.reduce((a, z) => (z.set_no > a.set_no ? z : a));
            onRemoveSet(last.id);
            void enqueue({ a: "delSet", sessionId, seId: ex.id, setId: last.id });
          }}>
          Remove set {ex.sets.length > 1 ? Math.max(...ex.sets.map((z) => z.set_no)) : ""}
        </button>
      </div>
    </div>
  );
}
