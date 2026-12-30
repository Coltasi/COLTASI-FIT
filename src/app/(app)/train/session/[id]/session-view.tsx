"use client";

import { isAssisted } from "@/lib/load";
import Link from "next/link";
import { useState, useTransition, type ReactNode } from "react";
import { IconPen, IconPlus } from "@/components/icons";
import { estimateMinutes, minPerSet } from "@/lib/duration";
import { exerciseKey } from "@/lib/exercise-match";
import { useSync } from "@/lib/offline/use-sync";
import type { LiveProps } from "@/lib/offline/types";
import { SKIP_LABEL } from "@/lib/owed";
import { unit, w } from "@/lib/units";
import { AbFinisher } from "./ab-finisher";
import { CheckInCard } from "./check-in-card";
import { DragList } from "./drag-list";
import { ExerciseCard } from "./exercise-card";
import { FinishBar } from "./finish-bar";
import { isDone, suggestions, summary, type SEx } from "./lift";
import { CoachNudge, WantMore, type Budget } from "./more";
import { OwedCard } from "./owed-card";
import { AddedTag, CoachTag, Row, Tags, WarmupRow } from "./parts";
import { PickSheet } from "./pick-sheet";
import { RampUpCard, rampCandidates } from "./ramp-up-card";
import { SkipSheet, WarmupSheet } from "./session-sheets";
import { STRETCH_MIN } from "@/lib/warmup";
import { useWorkout } from "./use-workout";
import { WorkoutOptions } from "./workout-options";

/** The workout screen. What changes during a workout lives in useWorkout; this file lays it out. */
export function SessionView(props: LiveProps) {
  const { session, candidates, units, checkIn, more, abPool = [], abSkip = [] } = props;
  const {
    exs, extras, setExtras, warmup, warmMin, openId, setOpenId, owed, fin, setFin, cardRef,
    roles, lastHeavyId, lastHeavyName, doneCount, skippedCount, hardCount, setCount,
    skip, patchSet, applyPicks, addExtraLocal, takeOwed, leaveOwed, toggleExtra, chooseWarmup,
    changeWarmupMin, dropOrder, moveAfterHeavy, holdAdvance, addSetLocal, removeSetLocal, startWith,
  } = useWorkout(props);
  const editing = !!session.editing;
  const holiday = !!session.holiday;
  const label = session.kind === "custom" ? "Custom" : session.kind === "kettlebell" ? "Kettlebell" : "The Split";
  const sync = useSync();
  const unsynced = sync.items.some((q) => "sessionId" in q.op && q.op.sessionId === session.id);
  const [pending, start] = useTransition();
  // Which pop-up sheet is showing.
  const [warmSheet, setWarmSheet] = useState(false);
  const [skipFor, setSkipFor] = useState<SEx | null>(null);
  const [sheet, setSheet] = useState<{ mode: "swap" | "add"; ex?: SEx } | null>(() => (session.kind === "custom" && !props.exercises.length ? { mode: "add" } : null));

  // Ramp-up is its own block in the workout: you pick which lift it's for (not logged, not counted).
  // A holiday workout has one or two light bells, so there is nothing to ramp to.
  const rampChoices = editing || holiday ? [] : rampCandidates(exs);

  // Plan order: rows before the open lift (warm-up first), the open lift, rows after it.
  const openPos = exs.findIndex((e) => e.id === openId);
  const open = openPos < 0 ? null : exs[openPos];
  const exRow = (e: SEx) => e.skipped
    ? <Row key={e.id} done={false} dashed muted name={e.name} sub={e.skill ? "Skipped · tap to undo" : `Skipped · ${SKIP_LABEL[e.skipped]} · Coach will remind you · tap to undo`} onClick={() => skip(e, null)} />
    : isDone(e)
    ? (() => { const sm = summary(e, units); return (
        <Row key={e.id} done muted name={e.name} sub={sm.text} onClick={() => setOpenId(e.id)}
          tag={Tags({ items: [e.added ? <AddedTag key="a" /> : null, sm.beat ? <span key="b" className="tag jade">↑ Beat last time</span> : null] })} />
      ); })()
    : <Row key={e.id} done={false} name={e.name} onClick={() => setOpenId(e.id)}
        tag={Tags({ items: [e.added ? <AddedTag key="a" /> : null, roles.get(e.id) === "misplaced" ? <span key="m" className="tag ember">Move after your heavy lifts</span> : e.coach ? <CoachTag key="c" call={e.coach} /> : null] })}
        sub={`${e.plan}${e.last?.top != null ? ` · last ${w(e.last.top, units)} ${unit(units)}${isAssisted(e.name) ? " help" : ""}` : ""}${e.subFor ? ` · for ${e.subFor}` : ""}`} />;

  // Its own row only next to a machine: when stretching is the warm-up, the warm-up row covers it.
  const alsoStretch = extras.stretch && warmup !== "stretch";

  // Workout length: extras past 60 minutes swap a lift out instead of piling on.
  const estMin = estimateMinutes({ lifts: exs.map((e) => ({ name: e.name, sets: e.sets.length, skipped: !!e.skipped })), warmupMin: warmMin + (alsoStretch ? STRETCH_MIN : 0), finisher: session.finisher, cooldown: session.cooldown });
  const budget: Budget = {
    minutes: estMin,
    swappable: exs.filter((e) => !e.skipped && !e.skill && !e.sets.some((z) => z.done)).map((e) => ({ id: e.id, name: e.name, minutes: e.sets.length * minPerSet(e.name) })),
  };

  const top: ReactNode[] = [
    <WarmupRow key="warmup" warmup={warmup} min={warmMin} done={extras.warmup_done}
      onToggle={() => (warmup ? toggleExtra("warmup_done") : setWarmSheet(true))} onChange={() => setWarmSheet(true)} />,
  ];
  if (alsoStretch) top.push(
    <Row key="stretch" done={extras.stretch_done} muted={extras.stretch_done} dashed name={`Stretching · ${STRETCH_MIN} min`} onClick={() => toggleExtra("stretch_done")} />,
  );
  (open ? exs.slice(0, openPos) : exs).forEach((e) => top.push(exRow(e)));

  const after = open ? exs.slice(openPos + 1) : [];
  const bottom: ReactNode[] = [];
  const dragRows = after.filter((e) => !e.skipped && !isDone(e));
  after.filter((e) => e.skipped || isDone(e)).forEach((e) => bottom.push(exRow(e)));
  if (fin.on) bottom.push(
    <AbFinisher key="finisher" sessionId={session.id} initial={fin.moves} pool={abPool} skip={abSkip}
      onDone={(d) => setExtras((x) => ({ ...x, finisher_done: d }))} onChange={(moves) => setFin({ on: true, moves })} />,
  );
  if (session.cooldown) bottom.push(
    <Row key="cooldown" done={extras.cooldown_done} muted={extras.cooldown_done} dashed name="Cool-down · 5 min" sub="Stretch and breathing" onClick={() => toggleExtra("cooldown_done")} />,
  );

  return (
    <main className="screen">
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between" }}>
        <div>
          <p className="lab" style={{ color: "var(--ember-text)" }}>{editing ? "Editing" : "In progress"} · {label}</p>
          <h1 className="disp" style={{ fontSize: 30, marginTop: 2 }}>{session.title.replace(/\s*·\s*.*$/, "")}</h1>
          {session.kind === "custom" ? <p className="cap" style={{ marginTop: 4 }}>No plan. Build it as you go.</p> : null}
        </div>
        <div style={{ display: "flex", gap: 8, flexShrink: 0 }}>
          <WorkoutOptions sessionId={session.id} editing={editing} />
          {/* The Edit screen works from the server's copy, so it waits until this workout is synced. */}
          {unsynced || !sync.online ? null : <Link prefetch={false} href={`/train/session/${session.id}/edit`} className="btn2" style={{ marginTop: 6 }}>Edit</Link>}
        </div>
      </div>

      {editing ? (
        <div style={{ background: "var(--tint-ember)", border: "1.5px solid var(--ember)", borderRadius: 14, padding: "12px 14px", display: "flex", gap: 10, alignItems: "center", color: "var(--ember-text)" }}>
          <IconPen size={18} />
          <p style={{ fontSize: 15, fontWeight: 600, margin: 0 }}>Editing a finished workout. Changes save to the original date.</p>
        </div>
      ) : null}

      {exs.length ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <div style={{ display: "flex", gap: 4 }}>
            {exs.map((e) => (
              <div key={e.id} style={{ height: 6, borderRadius: 3, flex: 1, background: e.skipped ? "var(--mist)" : isDone(e) ? "var(--navy)" : e.id === openId ? "var(--ember)" : "var(--line-strong)" }} />
            ))}
          </div>
          <p className="cap"><span className="num" style={{ color: "var(--navy)" }}>{doneCount}</span> of {exs.length} lifts done{skippedCount ? ` · ${skippedCount} skipped` : ""} · about {estMin} min</p>
        </div>
      ) : null}

      {owed.length ? <OwedCard owed={owed} pending={pending} onAdd={takeOwed} onDrop={leaveOwed} /> : null}

      {more?.nudge && !editing ? <CoachNudge sessionId={session.id} nudge={more.nudge} units={units} budget={budget} onAdd={addExtraLocal} /> : null}

      <div className="card clip">{top}</div>

      {rampChoices.length ? <RampUpCard sessionId={session.id} choices={rampChoices} units={units} onPick={startWith} /> : null}

      {open ? (
        <div ref={cardRef} style={{ scrollMarginTop: 12 }}>
          <ExerciseCard key={open.id} ex={open} units={units} sessionId={session.id} holiday={holiday}
            role={roles.get(open.id) ?? null} lastHeavyName={lastHeavyName}
            onMoveAfter={lastHeavyId ? () => moveAfterHeavy(open) : undefined}
            onSwap={() => setSheet({ mode: "swap", ex: open })}
            onSkip={() => (open.skill ? skip(open, "time") : setSkipFor(open))}
            onPatch={patchSet}
            onPress={holdAdvance}
            onAddSet={(s) => addSetLocal(open.id, s)}
            onRemoveSet={(id) => removeSetLocal(open.id, id)} />
        </div>
      ) : null}

      {exs.some((e) => !e.skill) ? (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", background: "var(--navy-fill)", color: "#fff", borderRadius: 18, padding: "16px 20px" }}>
          <span style={{ fontSize: 17, fontWeight: 600 }}>{holiday ? "Sets done today" : "Hard sets today"}</span>
          <span className="disp" style={{ fontSize: 28, color: "#fff" }}>{holiday ? setCount : hardCount}</span>
        </div>
      ) : null}

      {dragRows.length ? (
        <div className="card clip">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", padding: "12px 16px 4px" }}>
            <span className="ln">Up next</span>
            <span className="cap">Hold a lift, then drag</span>
          </div>
          <DragList items={dragRows.map((e) => ({ id: e.id, node: exRow(e) }))} onDrop={dropOrder} />
        </div>
      ) : null}

      {bottom.length ? <div className="card clip">{bottom}</div> : null}

      <div style={{ display: "grid", gridTemplateColumns: more && !editing ? "repeat(2, minmax(0, 1fr))" : "1fr", gap: 10 }}>
      <button type="button" onClick={() => setSheet({ mode: "add" })} className="card flat"
        style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 14px", minHeight: 64, border: "1.5px dashed var(--mist)", background: "transparent", cursor: "pointer", textAlign: "left", width: "100%", color: "var(--navy)" }}>
        <span style={{ width: 28, height: 28, borderRadius: "50%", background: "var(--tint-ember)", color: "var(--ember-text)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}><IconPlus /></span>
        <span><span className="ln" style={{ display: "block" }}>Add exercise</span><span className="cap">{session.kind === "split" && !editing ? "Kept for next time" : "Add a lift to this session"}</span></span>
      </button>
      {more && !editing ? <WantMore sessionId={session.id} more={more} units={units} budget={budget} onAdd={addExtraLocal} /> : null}
      </div>
      {session.kind === "custom" ? <p className="cap">Saves to History and Lifting Progress like any other session.</p> : null}

      <CheckInCard formId="finish-form" initial={editing ? checkIn : undefined} />

      <FinishBar sessionId={session.id} editing={editing} pending={pending} start={start} />

      {sheet ? (
        <PickSheet
          mode={sheet.mode}
          title={sheet.mode === "swap" ? `Swap ${sheet.ex?.name}` : "Add exercise"}
          options={suggestions(sheet.mode, sheet.ex ?? null, exs, candidates)}
          all={candidates.filter((c) => !exs.some((e) => exerciseKey(e.name) === exerciseKey(c.name)))}
          units={units}
          pending={pending}
          onClose={() => setSheet(null)}
          onApply={(names) => { setSheet(null); applyPicks(sheet, names); }}
        />
      ) : null}

      {skipFor ? <SkipSheet name={skipFor.name} onPick={(r) => { setSkipFor(null); skip(skipFor, r); }} onClose={() => setSkipFor(null)} /> : null}

      {warmSheet ? (
        <WarmupSheet warmup={warmup} min={warmMin} stretch={extras.stretch} onStretch={() => toggleExtra("stretch")} onLength={changeWarmupMin} onPick={(k) => { setWarmSheet(false); chooseWarmup(k); }} onClose={() => setWarmSheet(false)} />
      ) : null}
    </main>
  );
}
