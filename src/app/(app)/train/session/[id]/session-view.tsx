"use client";

import Link from "next/link";
import { AbFinisher } from "./ab-finisher";
import { CoachNudge, WantMore, type Budget, type More } from "./more";
import { estimateMinutes, minPerSet } from "@/lib/duration";
import type { AbPick } from "@/lib/finisher";
import { useEffect, useMemo, useRef, useState, useTransition, type CSSProperties, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { IconCheck, IconDown, IconFlame, IconPlus, IconPen, IconSmile, IconX } from "@/components/icons";
import { Ring, Sheet } from "@/components/sheet";
import { toKg, unit, w, type Units } from "@/lib/units";
import { fmtShort } from "@/lib/dates";
import { GUIDES } from "@/lib/exercise-guides";
import type { Candidate, LastTime } from "@/lib/data";
import { exerciseKey } from "@/lib/exercise-match";
import { lastLine, searchCandidates } from "@/components/exercise-search";
import { DragList } from "./drag-list";
import { cancelEdit, saveEditedSession } from "../../actions";
import { enqueue, flushFor, uuid } from "@/lib/offline/outbox";
import { useSync } from "@/lib/offline/use-sync";
import type { NewLift } from "@/lib/offline/types";
import { AB_FINISHER_NAME, type AbMove } from "@/lib/finisher";
import type { Extra } from "@/lib/muscles";
import { WarmupLength } from "@/components/warmup-length";
import { CheckInCard } from "./check-in-card";
import { WorkoutOptions } from "./workout-options";
import { GRIND_CUE, SET_EFFORT_LABEL, isHardSet, type SetEffort } from "@/lib/set-effort";
import { FINISHER_CUE, PRIMER_CUE, balanceRoles, type Role } from "@/lib/placement";
import { SKIP_LABEL, owedLine, type Owed, type SkipReason } from "@/lib/owed";

export type SSet = { id: string; set_no: number; weight_kg: number | null; reps: number | null; done: boolean; effort?: SetEffort | null };
/** Coach's change for this lift next time (from the latest Coach read), shown as a tag and prefilled on set 1. */
export type CoachCall = { tone: "up" | "down"; text: string; kg: number | null };
export type SEx = {
  id: string; exerciseId: string; name: string; plan: string; subFor: string | null; last: LastTime | null; coach?: CoachCall | null; sets: SSet[];
  /** Skipped today, and why. Counts as handled for progress, logs nothing. */
  skipped: SkipReason | null;
  /** Old warm-up skill block (crow pose, now retired): reps are seconds held, no weight. Kept so past sessions still read right. */
  skill: boolean;
  /** Added to this workout (Want more?, the Coach, Add exercise, owed lifts): shown with an Added tag. */
  added?: boolean;
};
type Session = {
  id: string; kind: string; title: string;
  warmup: string | null; warmup_min: number; warmup_done: boolean; cooldown: boolean; cooldown_done: boolean;
  finisher: boolean; finisher_done: boolean;
  finisher_moves?: { name: string; dose: string; sets?: number; done?: boolean }[];
  /** A finished workout reopened to fix it: Save keeps its date, Cancel puts it back. */
  editing?: boolean;
};

const WARMUP_LABEL: Record<string, string> = { stairs: "Stairs", elliptical: "Elliptical", treadmill: "Treadmill", rower: "Rower" };
const WARMUP_KEYS = Object.keys(WARMUP_LABEL);
/** How long to wait after a rating tap before moving to the next lift. */
const RATE_PAUSE_MS = 2000;
const isDone = (e: SEx) => !!e.skipped || (e.sets.length > 0 && e.sets.every((s) => s.done));
const SKIP_REASONS: SkipReason[] = ["sore", "equipment", "time"];
const actBtn: CSSProperties = { flex: 1, minWidth: 0, height: 48, padding: "0 8px", fontSize: 16, borderRadius: 12, textDecoration: "none", whiteSpace: "nowrap" };
const rowBtn: CSSProperties = { width: "100%", background: "none", borderLeft: 0, borderRight: 0, borderBottom: 0, textAlign: "left", cursor: "pointer" };

function Dot({ done, dashed }: { done: boolean; dashed?: boolean }) {
  return done ? (
    <span style={{ width: 26, height: 26, borderRadius: "50%", background: "var(--navy-fill)", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}><IconCheck size={14} /></span>
  ) : (
    <span style={{ width: 26, height: 26, borderRadius: "50%", border: `1.5px ${dashed ? "dashed" : "solid"} var(--check-line)`, flexShrink: 0 }} />
  );
}

function Row({ done, dashed, name, sub, muted, tag, onClick }: { done: boolean; dashed?: boolean; name: string; sub?: string; muted?: boolean; tag?: ReactNode; onClick?: () => void }) {
  return (
    <button type="button" className="row" onClick={onClick} style={rowBtn}>
      <Dot done={done} dashed={dashed} />
      <div style={{ flexGrow: 1 }}>
        <p className="ln" style={{ color: muted ? "var(--muted)" : "var(--navy)" }}>{name}</p>
        {sub ? <p className="cap">{sub}</p> : null}
        {tag ? <div style={{ marginTop: 6 }}>{tag}</div> : null}
      </div>
    </button>
  );
}

function AddedTag() {
  return <span className="tag blue" style={{ display: "inline-flex", alignItems: "center", gap: 4 }}><IconPlus size={14} />Added</span>;
}

/** Tags side by side, wrapping when there's no room. */
function Tags({ items }: { items: ReactNode[] }) {
  const xs = items.filter(Boolean);
  return xs.length ? <span style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>{xs}</span> : undefined;
}

/** The Coach's call on an upcoming lift, as a visible tag with the bird. */
function CoachTag({ call }: { call: CoachCall }) {
  return (
    <span className={`tag ${call.tone === "up" ? "jade" : "ember"}`} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/brand/coltasi-bird.svg" alt="" width={16} height={16} />Coach: {call.text}
    </span>
  );
}

/** Warm-up: tap the row to tick it off, tap Change to switch the machine or length at any point in the workout. */
function WarmupRow({ warmup, min, done, onToggle, onChange }: { warmup: string | null; min: number; done: boolean; onToggle: () => void; onChange: () => void }) {
  return (
    <div className="row">
      <button type="button" onClick={onToggle} aria-label="Warm-up done" style={{ background: "none", border: 0, padding: 0, cursor: "pointer", display: "flex" }}>
        <Dot done={done} />
      </button>
      <button type="button" onClick={onToggle} style={{ flexGrow: 1, background: "none", border: 0, padding: 0, textAlign: "left", cursor: "pointer", font: "inherit", color: "inherit" }}>
        <p className="ln" style={{ color: done ? "var(--muted)" : "var(--navy)" }}>{warmup ? `Warm-up · ${WARMUP_LABEL[warmup] ?? warmup}` : "Warm-up"}</p>
        <p className="cap">{warmup ? `${min} min` : `${min} min · pick a machine`}</p>
      </button>
      <button type="button" onClick={onChange} className="pill">{warmup ? "Change" : "Choose"}</button>
    </div>
  );
}

export function SessionView({ session, exercises: initial, candidates, owed: initialOwed, initialOpen, units, checkIn, more, abPool = [], abSkip = [] }: {
  session: Session; exercises: SEx[]; candidates: Candidate[]; owed: Owed[]; initialOpen: string | null; units: Units; more?: More;
  abPool?: AbPick[]; abSkip?: string[];
  checkIn?: { feel: string | null; pains: string[]; notes: string | null; effort?: string | null };
}) {
  const editing = !!session.editing;
  const router = useRouter();
  const [exs, setExs] = useState(initial);
  const [extras, setExtras] = useState({ warmup_done: session.warmup_done, finisher_done: session.finisher_done, cooldown_done: session.cooldown_done });
  const [warmup, setWarm] = useState<string | null>(session.warmup);
  const [warmMin, setWarmMin] = useState(session.warmup_min);
  const [warmSheet, setWarmSheet] = useState(false);
  const [openId, setOpenId] = useState<string | null>(() =>
    (initialOpen && initial.some((e) => e.id === initialOpen) ? initialOpen : null) ?? initial.find((e) => !isDone(e))?.id ?? null);
  const [owed, setOwed] = useState(initialOwed);
  // The ab finisher lives here so a core move added from Want more shows straight away.
  const [fin, setFin] = useState<{ on: boolean; moves: AbMove[] }>({ on: session.finisher, moves: session.finisher_moves ?? [] });
  const sync = useSync();
  const unsynced = sync.items.some((q) => "sessionId" in q.op && q.op.sessionId === session.id);
  const [finishNote, setFinishNote] = useState<string | null>(null);
  // Opening a workout starts at the top, not wherever the last page was scrolled to.
  useEffect(() => { window.scrollTo(0, 0); }, [session.id]);
  // When a different lift opens, bring its card's top into view (rows above it can shift the page).
  const cardRef = useRef<HTMLDivElement | null>(null);
  const firstOpen = useRef(true);
  useEffect(() => {
    if (firstOpen.current) { firstOpen.current = false; return; }
    const el = cardRef.current;
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [openId]);
  /** Pending move to the next lift after the last rating tap. */
  const advance = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (advance.current) clearTimeout(advance.current); }, []);
  const [skipFor, setSkipFor] = useState<SEx | null>(null);
  const [sheet, setSheet] = useState<{ mode: "swap" | "add"; ex?: SEx } | null>(() => (session.kind === "custom" && !initial.length ? { mode: "add" } : null));
  const [pending, start] = useTransition();
  // Set ticks save without refreshing other screens (keeps logging fast), so when you leave the
  // workout, drop the remembered tabs and show Today/History with the new sets.
  useEffect(() => () => router.refresh(), [router]);
  // Balance work vs heavy lifts: primers before (no rating), loaded Bosu after (finisher).
  const { roles, lastHeavyId } = balanceRoles(exs.map((e) => ({
    id: e.id, name: e.name, skipped: e.skipped,
    heaviestKg: Math.max(0, ...e.sets.filter((z) => z.done).map((z) => z.weight_kg ?? 0), e.last?.top ?? 0) || null,
  })));
  const lastHeavyName = exs.find((e) => e.id === lastHeavyId)?.name ?? null;
  const rated = (e: SEx) => !e.skill && roles.get(e.id) !== "primer";
  const doneCount = exs.filter(isDone).length;
  const skippedCount = exs.filter((e) => e.skipped).length;
  const hardCount = exs.filter(rated).reduce((n, e) => n + e.sets.filter((z) => z.done && isHardSet(z.effort)).length, 0);

  function skip(ex: SEx, reason: SkipReason | null) {
    setSkipFor(null);
    setExs((prev) => {
      const next = prev.map((e) => (e.id === ex.id ? { ...e, skipped: reason } : e));
      if (reason) setOpenId(next.find((e) => !isDone(e))?.id ?? null);
      else setOpenId(ex.id);
      return next;
    });
    void enqueue({ a: "skip", sessionId: session.id, seId: ex.id, reason });
  }

  /** A lift picked by name (Add exercise, swap, owed, Want more), with ids made on the phone. */
  function newLift(name: string, opts: { sets?: number; reps?: string | null; added?: boolean; oneOff?: boolean } = {}): NewLift {
    const c = candidates.find((x) => exerciseKey(x.name) === exerciseKey(name));
    const reps = (c?.last?.sets ?? []).map((z) => z.reps).filter((r): r is number => r != null);
    const lo = reps.length ? Math.min(...reps) : null, hi = reps.length ? Math.max(...reps) : null;
    const targetSets = opts.sets != null ? Math.min(6, Math.max(1, Math.round(opts.sets) || 3)) : Math.min(10, Math.max(3, reps.length));
    const repRange = opts.reps !== undefined ? (opts.reps || null) : lo == null ? "8–12" : lo === hi ? String(lo) : `${lo}–${hi}`;
    return {
      seId: uuid(), exerciseId: c?.id ?? null, name: c?.name ?? name.trim().replace(/\s+/g, " ").slice(0, 80),
      targetSets, repRange, added: !!opts.added, oneOff: !!opts.oneOff,
      setIds: Array.from({ length: targetSets }, () => uuid()), last: c?.last ?? null,
    };
  }
  const asView = (l: NewLift): SEx => ({
    id: l.seId, exerciseId: l.exerciseId ?? "", name: l.name, plan: `${l.targetSets} × ${l.repRange ?? "?"}`, subFor: null, skipped: null, skill: false,
    added: !!l.added || !!l.oneOff, last: l.last ?? null, coach: null,
    sets: l.setIds.map((id, k) => ({ id, set_no: k + 1, weight_kg: null, reps: null, done: false, effort: null })),
  });
  /** Puts new lifts in (replacing one, or after one, or at the end) and queues the change. */
  function placeLifts(lifts: NewLift[], o: { replace?: string | null; afterId?: string | null; owedId?: string | null } = {}) {
    if (!lifts.length) return;
    const views = lifts.map(asView);
    const base = exs.filter((e) => e.id !== o.replace);
    let at = o.replace ? exs.findIndex((e) => e.id === o.replace) : o.afterId ? base.findIndex((e) => e.id === o.afterId) + 1 : base.length;
    if (at < 0 || at > base.length) at = base.length;
    const next = [...base.slice(0, at), ...views, ...base.slice(at)];
    setExs(next);
    setOpenId(views[0].id);
    void enqueue({ a: "lifts", sessionId: session.id, lifts, replace: o.replace ?? null, owedId: o.owedId ?? null, order: next.map((e) => e.id) });
  }
  /** Want more / the Coach's nudge: core moves become today's ab finisher, anything else a lift for today only. */
  function addExtraLocal(e: Extra, swapOut?: string) {
    if (swapOut) {
      setExs((prev) => prev.map((x) => (x.id === swapOut ? { ...x, skipped: "time" } : x)));
      void enqueue({ a: "skip", sessionId: session.id, seId: swapOut, reason: "time" });
    }
    if (e.group === "core") {
      const moves: AbMove[] = [{ name: e.name, dose: (e.reps ?? "").slice(0, 40), sets: e.sets, done: false }];
      if (fin.on && fin.moves.length === 1 && fin.moves[0].name.toLowerCase() === e.name.toLowerCase()) return;
      setFin({ on: true, moves });
      setExtras((x) => ({ ...x, finisher_done: false }));
      void enqueue({ a: "finisher", sessionId: session.id, finisher: { name: AB_FINISHER_NAME, moves } });
      return;
    }
    placeLifts([newLift(e.name, { sets: e.sets, reps: (e.reps ?? "").slice(0, 20), oneOff: true })]);
  }

  function takeOwed(o: Owed) {
    setOwed((p) => p.filter((x) => x.id !== o.id));
    placeLifts([newLift(o.name, { oneOff: true })], { owedId: o.id });
  }

  function leaveOwed(o: Owed) {
    setOwed((p) => p.filter((x) => x.id !== o.id));
    void enqueue({ a: "dropOwed", owedId: o.id });
  }
  const label = session.kind === "custom" ? "Custom" : session.kind === "kettlebell" ? "Kettlebell" : "The Split";

  function patchSet(exId: string, setId: string, patch: Partial<SSet>) {
    if (advance.current) clearTimeout(advance.current);
    setExs((prev) => prev.map((e) => (e.id !== exId ? e : { ...e, sets: e.sets.map((z) => (z.id === setId ? { ...z, ...patch } : z)) })));
    // Move on once every set is ticked, and for working sets rated too. Ratings are cycled with
    // taps on the same button, so wait for the tapping to stop before closing the lift.
    const ex = exs.find((e) => e.id === exId);
    const move = () => setExs((prev) => {
      const cur = prev.find((e) => e.id === exId);
      if (cur && isDone(cur) && (!rated(cur) || cur.sets.every((z) => z.effort))) {
        const next = prev.find((e) => !isDone(e))?.id ?? null;
        setOpenId((id) => (id === exId ? next : id));
      }
      return prev;
    });
    if (ex && !rated(ex)) { if (patch.done) move(); }
    else if (patch.effort) advance.current = setTimeout(move, RATE_PAUSE_MS);
  }

  function toggleExtra(field: keyof typeof extras) {
    const v = !extras[field];
    setExtras({ ...extras, [field]: v });
    void enqueue({ a: "extra", sessionId: session.id, field, value: v });
  }

  function applySheet(names: string[]) {
    const s = sheet;
    if (!s || !names.length) { setSheet(null); return; }
    setSheet(null);
    const picks = [...new Set(names.map((x) => x.trim()).filter(Boolean))].slice(0, 8).map((n) => newLift(n, { added: s.mode === "add" && session.kind === "split" }));
    if (s.mode === "swap" && s.ex) {
      if (s.ex.sets.some((z) => z.done)) return; // logged lifts are locked
      placeLifts(picks, { replace: s.ex.id });
    } else placeLifts(picks);
  }

  // Ramp-up is its own block in the workout: you pick which lift it's for (not logged, not counted).
  const rampChoices = editing ? [] : rampCandidates(exs);
  type Item = { kind: "ex"; id: string; ex: SEx };
  const items: Item[] = exs.map((e): Item => ({ kind: "ex", id: e.id, ex: e }));

  // Plan order: rows before the open entry (warm-up first), the open entry, rows after it.
  const openPos = items.findIndex((it) => it.id === openId);
  const cut = openPos < 0 ? items.length : openPos;
  const open = openPos < 0 ? null : items[openPos];
  const itemRow = (it: Item) => exRow(it.ex);
  const exRow = (e: SEx) => e.skipped
    ? <Row key={e.id} done={false} dashed muted name={e.name} sub={e.skill ? "Skipped · tap to undo" : `Skipped · ${SKIP_LABEL[e.skipped]} · Coach will remind you · tap to undo`} onClick={() => skip(e, null)} />
    : isDone(e)
    ? (() => { const sm = summary(e, units); return (
        <Row key={e.id} done muted name={e.name} sub={sm.text} onClick={() => setOpenId(e.id)}
          tag={Tags({ items: [e.added ? <AddedTag key="a" /> : null, sm.beat ? <span key="b" className="tag jade">↑ Beat last time</span> : null] })} />
      ); })()
    : <Row key={e.id} done={false} name={e.name} onClick={() => setOpenId(e.id)}
        tag={Tags({ items: [e.added ? <AddedTag key="a" /> : null, roles.get(e.id) === "misplaced" ? <span key="m" className="tag ember">Move after your heavy lifts</span> : e.coach ? <CoachTag key="c" call={e.coach} /> : null] })}
        sub={`${e.plan}${e.last?.top != null ? ` · last ${w(e.last.top, units)} ${unit(units)}` : ""}${e.subFor ? ` · for ${e.subFor}` : ""}`} />;

  // Workout length: extras past 60 minutes swap a lift out instead of piling on.
  const estMin = estimateMinutes({ lifts: exs.map((e) => ({ name: e.name, sets: e.sets.length, skipped: !!e.skipped })), warmupMin: warmMin, finisher: session.finisher, cooldown: session.cooldown });
  const budget: Budget = {
    minutes: estMin,
    swappable: exs.filter((e) => !e.skipped && !e.skill && !e.sets.some((z) => z.done)).map((e) => ({ id: e.id, name: e.name, minutes: e.sets.length * minPerSet(e.name) })),
  };

  const top: ReactNode[] = [
    <WarmupRow key="warmup" warmup={warmup} min={warmMin} done={extras.warmup_done}
      onToggle={() => (warmup ? toggleExtra("warmup_done") : setWarmSheet(true))} onChange={() => setWarmSheet(true)} />,
  ];
  items.slice(0, cut).forEach((it) => top.push(itemRow(it)));

  const after = items.slice(openPos < 0 ? items.length : openPos + 1);
  const bottom: ReactNode[] = [];
  const dragRows = after.filter((it) => !it.ex.skipped && !isDone(it.ex));
  after.filter((it) => it.ex.skipped || isDone(it.ex)).forEach((it) => bottom.push(itemRow(it)));
  // Lifts still to come: hold one and drag it to change the order. Saved straight away.
  const dropOrder = (order: string[], moved: string) => {
    const before = exs.filter((e) => !order.includes(e.id));
    const next = [...before, ...order.map((id) => exs.find((e) => e.id === id)!)];
    setExs(next);
    const i = next.findIndex((e) => e.id === moved);
    const prev = i > 0 ? next[i - 1].id : null;
    if (prev) void enqueue({ a: "order", sessionId: session.id, order: next.map((e) => e.id) });
  };
  if (fin.on) bottom.push(
    <AbFinisher key={`finisher-${fin.moves.map((m) => m.name).join("|")}`} sessionId={session.id} initial={fin.moves} pool={abPool} skip={abSkip}
      onDone={(d) => setExtras((x) => ({ ...x, finisher_done: d }))} onChange={(moves) => setFin({ on: true, moves })} />,
  );
  if (session.cooldown) bottom.push(
    <Row key="cooldown" done={extras.cooldown_done} muted={extras.cooldown_done} dashed name="Cool-down · 5 min" sub="Stretch and breathing" onClick={() => toggleExtra("cooldown_done")} />,
  );

  return (
    <main className="screen">
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between" }}>
        <div>
          <p className="lab" style={{ color: "var(--rust)" }}>{editing ? "Editing" : "In progress"} · {label}</p>
          <h1 className="disp" style={{ fontSize: 30, marginTop: 2 }}>{session.title}</h1>
          {session.kind === "custom" ? <p className="cap" style={{ marginTop: 4 }}>No plan. Build it as you go.</p> : null}
        </div>
        <div style={{ display: "flex", gap: 8, flexShrink: 0 }}>
          <WorkoutOptions sessionId={session.id} editing={editing} />
          {/* The Edit screen works from the server's copy, so it waits until this workout is synced. */}
          {unsynced || !sync.online ? null : <Link prefetch={false} href={`/train/session/${session.id}/edit`} className="btn2" style={{ marginTop: 6 }}>Edit</Link>}
        </div>
      </div>

      {editing ? (
        <div style={{ background: "var(--tint-ember)", border: "1.5px solid var(--ember)", borderRadius: 14, padding: "12px 14px", display: "flex", gap: 10, alignItems: "center", color: "var(--rust)" }}>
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

      {owed.length ? (
        <div className="card cream" style={{ padding: "14px 16px", display: "flex", flexDirection: "column", gap: 10 }}>
          <p className="lab" style={{ color: "var(--navy)" }}>Coach · owed from earlier</p>
          {owed.map((o) => (
            <div key={o.id} style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <div style={{ flexGrow: 1, minWidth: 0 }}>
                <p className="ln">{o.name}</p>
                <p className="cap">{owedLine(o)}</p>
                {o.skips30 >= 3 ? <p className="cap" style={{ color: "var(--rust)" }}>{o.skips30} skips this month. Is it soreness, or should we swap it?</p> : null}
              </div>
              <button type="button" className="btn2" disabled={pending} onClick={() => takeOwed(o)} style={{ flexShrink: 0 }}>Add</button>
              <button type="button" disabled={pending} onClick={() => leaveOwed(o)} className="pill">Drop</button>
            </div>
          ))}
          <p className="cap" style={{ fontSize: 15 }}>Added for today only. It won&apos;t change this day&apos;s plan.</p>
        </div>
      ) : null}

      {more?.nudge && !editing ? <CoachNudge sessionId={session.id} nudge={more.nudge} units={units} budget={budget} onAdd={addExtraLocal} /> : null}

      {top.length ? <div className="card clip">{top}</div> : null}

      {rampChoices.length ? <RampUpCard sessionId={session.id} choices={rampChoices} units={units} /> : null}

      {open?.kind === "ex" ? (
        <div ref={cardRef} style={{ scrollMarginTop: 12 }}>
        <ExerciseCard key={open.id} ex={open.ex} units={units} sessionId={session.id}
          role={roles.get(open.ex.id) ?? null} lastHeavyName={lastHeavyName}
          onMoveAfter={lastHeavyId ? () => {
            const rest = exs.filter((e) => e.id !== open.ex.id);
            const next = [...rest.slice(0, rest.findIndex((e) => e.id === lastHeavyId) + 1), open.ex, ...rest.slice(rest.findIndex((e) => e.id === lastHeavyId) + 1)];
            setExs(next);
            setOpenId(next.find((e) => !isDone(e) && e.id !== open.ex.id)?.id ?? null);
            void enqueue({ a: "order", sessionId: session.id, order: next.map((e) => e.id) });
          } : undefined}
          onSwap={() => setSheet({ mode: "swap", ex: open.ex })}
          onSkip={() => (open.ex.skill ? skip(open.ex, "time") : setSkipFor(open.ex))}
          onPatch={patchSet}
          onPress={() => { if (advance.current) clearTimeout(advance.current); }}
          onAddSet={(s) => setExs((prev) => prev.map((e) => (e.id === open.ex.id ? { ...e, sets: [...e.sets, s] } : e)))} />
        </div>
      ) : null}

      {exs.some((e) => !e.skill) ? (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", background: "var(--navy-fill)", color: "#fff", borderRadius: 18, padding: "16px 20px" }}>
          <span style={{ fontSize: 17, fontWeight: 600 }}>Hard sets today</span>
          <span className="disp" style={{ fontSize: 28, color: "#fff" }}>{hardCount}</span>
        </div>
      ) : null}

      {dragRows.length ? (
        <div className="card clip">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", padding: "12px 16px 4px" }}>
            <span className="ln">Up next</span>
            <span className="cap">Hold a lift, then drag</span>
          </div>
          <DragList items={dragRows.map((it) => ({ id: it.id, node: itemRow(it) }))} onDrop={dropOrder} />
        </div>
      ) : null}

      {bottom.length ? <div className="card clip">{bottom}</div> : null}

      <div style={{ display: "grid", gridTemplateColumns: more && !editing ? "repeat(2, minmax(0, 1fr))" : "1fr", gap: 10 }}>
      <button type="button" onClick={() => setSheet({ mode: "add" })} className="card flat"
        style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 14px", minHeight: 64, border: "1.5px dashed var(--mist)", background: "transparent", cursor: "pointer", textAlign: "left", width: "100%", color: "var(--navy)" }}>
        <span style={{ width: 28, height: 28, borderRadius: "50%", background: "var(--tint-ember)", color: "var(--rust)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}><IconPlus /></span>
        <span><span className="ln" style={{ display: "block" }}>Add exercise</span><span className="cap">{session.kind === "split" && !editing ? "Kept for next time" : "Add a lift to this session"}</span></span>
      </button>
      {more && !editing ? <WantMore sessionId={session.id} more={more} units={units} budget={budget} onAdd={addExtraLocal} /> : null}
      </div>
      {session.kind === "custom" ? <p className="cap">Saves to History and Lifting Progress like any other session.</p> : null}

      <CheckInCard formId="finish-form" initial={editing ? checkIn : undefined} />

      {editing ? (
        <form id="finish-form" onSubmit={(ev) => {
          // Editing a finished workout saves on the server, so every change has to be there first.
          ev.preventDefault();
          const fd = new FormData(ev.currentTarget);
          const cancel = (ev.nativeEvent as SubmitEvent).submitter?.getAttribute("data-cancel") === "1";
          start(async () => {
            if (!(await flushFor(session.id))) { setFinishNote("Saving edits needs signal. Your changes are safe on this phone; try again once you're connected."); return; }
            if (cancel) await cancelEdit(session.id);
            else await saveEditedSession(session.id, fd);
          });
        }}>
          <div style={{ display: "flex", gap: 8 }}>
            <button className="ghost" type="submit" data-cancel="1" disabled={pending} style={{ flex: 1 }}>Cancel</button>
            <button className="btn" type="submit" disabled={pending} style={{ flex: 2 }}>Save changes</button>
          </div>
        </form>
      ) : (
        <form id="finish-form" onSubmit={(ev) => {
          ev.preventDefault();
          const fd = new FormData(ev.currentTarget);
          const s = (k: string) => { const v = String(fd.get(k) ?? "").trim(); return v || null; };
          start(async () => {
            await enqueue({ a: "finish", sessionId: session.id, feel: s("feel"), pains: fd.getAll("pain").map(String), notes: s("notes"), effort: s("effort"), at: new Date().toISOString() });
            router.push("/train?finished=1");
          });
        }}>
          <div><button className="btn" type="submit" disabled={pending}>Finish workout</button></div>
        </form>
      )}
      {finishNote ? <p style={{ margin: 0, fontSize: 16, fontWeight: 600, color: "var(--rust)" }}>{finishNote}</p> : null}

      {sheet ? (
        <PickSheet
          mode={sheet.mode}
          title={sheet.mode === "swap" ? `Swap ${sheet.ex?.name}` : "Add exercise"}
          options={suggestions(sheet.mode, sheet.ex ?? null, exs, candidates)}
          all={candidates.filter((c) => !exs.some((e) => exerciseKey(e.name) === exerciseKey(c.name)))}
          units={units}
          pending={pending}
          onClose={() => setSheet(null)}
          onApply={applySheet}
        />
      ) : null}

      {skipFor ? (
        <Sheet title={`Skip ${skipFor.name}`} onClose={() => setSkipFor(null)}>
          <p className="cap">Why? Coach will remind you to come back to it within the week.</p>
          <div className="card flat clip">
            {SKIP_REASONS.map((r) => (
              <button key={r} type="button" className="row" onClick={() => skip(skipFor, r)} style={rowBtn}>
                <span className="ln" style={{ flexGrow: 1 }}>{r === "sore" ? "Sore" : r === "equipment" ? "No equipment" : "Short on time"}</span>
              </button>
            ))}
          </div>
        </Sheet>
      ) : null}

      {warmSheet ? (
        <Sheet title={`Warm-up · ${warmMin} min`} onClose={() => setWarmSheet(false)}>
          <WarmupLength value={warmMin} onChange={(m) => { setWarmMin(m); void enqueue({ a: "warmupMin", sessionId: session.id, min: m }); }} />
          <div className="card flat clip">
            {WARMUP_KEYS.map((k) => {
              const on = warmup === k;
              return (
                <button key={k} type="button" className="row" aria-pressed={on}
                  onClick={() => { setWarm(k); setWarmSheet(false); void enqueue({ a: "warmup", sessionId: session.id, warmup: k }); }}
                  style={{ ...rowBtn, background: on ? "var(--tint-ember-soft)" : "transparent" }}>
                  <Ring on={on} />
                  <span className="ln" style={{ flexGrow: 1 }}>{WARMUP_LABEL[k]}</span>
                </button>
              );
            })}
          </div>
        </Sheet>
      ) : null}
    </main>
  );
}

/** Swap: lifts that work the same main muscles first. Add: lifts you've done before. Never ones already in the session. */
function suggestions(mode: "swap" | "add", ex: SEx | null, exs: SEx[], candidates: Candidate[]): Candidate[] {
  const inSession = new Set(exs.map((e) => exerciseKey(e.name)));
  const pool = candidates.filter((c) => !inSession.has(exerciseKey(c.name)));
  const recent = (c: Candidate) => c.last?.date ?? "";
  if (mode === "swap" && ex) {
    const g = GUIDES[ex.subFor ?? ex.name] ?? GUIDES[ex.name];
    const main = new Set((g?.primary ?? []).map((m) => m.toLowerCase()));
    const all = new Set([...main, ...(g?.secondary ?? []).map((m) => m.toLowerCase())]);
    const score = (c: Candidate) => {
      const o = GUIDES[c.name];
      if (!o) return 0;
      return o.primary.reduce((s, m) => s + (main.has(m.toLowerCase()) ? 3 : all.has(m.toLowerCase()) ? 1 : 0), 0)
        + o.secondary.reduce((s, m) => s + (main.has(m.toLowerCase()) ? 1 : 0), 0);
    };
    const ranked = pool.map((c) => ({ c, s: score(c) })).filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s || (recent(b.c) > recent(a.c) ? 1 : -1)).map((x) => x.c);
    const fill = pool.filter((c) => !ranked.includes(c) && /Kettlebell|Farmer|Goblet|Turkish/.test(c.name));
    return [...ranked, ...fill].slice(0, 7);
  }
  const done = pool.filter((c) => c.last).sort((a, b) => (recent(b) > recent(a) ? 1 : -1));
  const rest = pool.filter((c) => !c.last && GUIDES[c.name]);
  return [...done, ...rest].slice(0, 8);
}

function PickSheet({ mode, title, options, all, units, pending, onClose, onApply }: {
  mode: "swap" | "add"; title: string; options: Candidate[]; all: Candidate[]; units: Units; pending: boolean;
  onClose: () => void; onApply: (names: string[]) => void;
}) {
  const [picks, setPicks] = useState<string[]>([]);
  const [own, setOwn] = useState("");
  const names = [...picks, ...(own.trim() ? [own.trim()] : [])];
  const n = names.length;
  // Typing searches the whole library (synonyms count: "kb swings" finds Kettlebell Swing).
  const q = own.trim();
  const shown = q ? searchCandidates(all, q, 8) : options;
  const noMatch = q.length > 0 && shown.length === 0;
  return (
    <Sheet title={title} onClose={onClose}>
      <p className="cap">{mode === "swap" ? "Pick one or more. Next time this day comes up, your swap is kept." : "Added lifts are kept for next time too."}</p>
      {shown.length || picks.length ? (
        <div className="card flat clip">
          {[...picks.filter((p) => !shown.some((o) => o.name === p)).map((p) => all.find((o) => o.name === p) ?? options.find((o) => o.name === p) ?? { name: p, last: null }), ...shown].map((o) => {
            const on = picks.includes(o.name);
            return (
              <button key={o.name} type="button" className="row" aria-pressed={on}
                onClick={() => { setPicks(on ? picks.filter((x) => x !== o.name) : [...picks, o.name]); if (!on) setOwn(""); }}
                style={{ ...rowBtn, background: on ? "var(--tint-ember-soft)" : "transparent" }}>
                <Ring on={on} />
                <span style={{ flexGrow: 1, minWidth: 0 }}>
                  <span className="ln" style={{ display: "block" }}>{o.name}</span>
                  <span className="cap">{lastLine(o, units)}</span>
                </span>
              </button>
            );
          })}
        </div>
      ) : null}
      <form onSubmit={(e) => { e.preventDefault(); onApply(names); }} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <label style={{ display: "block" }}><span className="flab">Search or type your own</span>
          <input className="fld" value={own} onChange={(e) => setOwn(e.target.value)} placeholder="e.g. KB swings" autoComplete="off" />
          {noMatch ? <span className="cap">No match. It will be added as a new exercise.</span> : null}
        </label>
        <button type="submit" className="btn" disabled={pending || !n}>
          {pending ? "Saving…" : mode === "swap" ? (n ? `Swap in ${n}` : "Swap") : (n ? `Add ${n}` : "Add")}
        </button>
      </form>
    </Sheet>
  );
}

/** One plain line for a finished lift: its top set, not a row of numbers. Plus whether it beat last time's top set. */
function summary(e: SEx, units: Units): { text: string; beat: boolean } {
  const done = e.sets.filter((s) => s.done);
  const n = `${done.length} ${done.length === 1 ? "set" : "sets"}`;
  if (e.skill) return { text: `${n} · best hold ${Math.max(0, ...done.map((s) => s.reps ?? 0))} s`, beat: false };
  const loaded = done.filter((s) => (s.weight_kg ?? 0) > 0);
  if (!loaded.length) return { text: `${n} · best ${Math.max(0, ...done.map((s) => s.reps ?? 0))} reps`, beat: false };
  const top = loaded.reduce((a, s) => ((s.weight_kg ?? 0) > (a.weight_kg ?? 0) || ((s.weight_kg ?? 0) === (a.weight_kg ?? 0) && (s.reps ?? 0) > (a.reps ?? 0)) ? s : a));
  const lastTop = e.last?.top ?? null;
  const lastTopReps = lastTop != null ? Math.max(0, ...(e.last?.sets ?? []).filter((z) => z.weight_kg === lastTop).map((z) => z.reps ?? 0)) : 0;
  const beat = lastTop != null && ((top.weight_kg ?? 0) > lastTop + 0.01 || (Math.abs((top.weight_kg ?? 0) - lastTop) < 0.01 && (top.reps ?? 0) > lastTopReps));
  return { text: `${n} · top set ${w(top.weight_kg!, units)} ${unit(units)} × ${top.reps ?? "?"}`, beat };
}


/** Bells you own (kg). Tap one to fill the current set's weight on kettlebell lifts. */
const BELLS_KG = [8, 12, 16, 20, 24, 30];
const isBellLift = (name: string) => /kettlebell|\bkb\b|goblet|swing|turkish|farmer|snatch|windmill|halo/i.test(name);

/** How a logged set compares with the same set last time: more weight wins, then more reps at the same weight. */
function beat(kg: number | null, reps: number | null, last: { weight_kg: number | null; reps: number | null } | undefined, units: Units): string | null {
  if (!last || reps == null) return null;
  const lk = last.weight_kg, lr = last.reps;
  if (kg != null && lk != null && kg > lk + 0.01) return `+${w(kg - lk, units)} ${unit(units)}`;
  const sameWeight = (kg == null && lk == null) || (kg != null && lk != null && Math.abs(kg - lk) < 0.01);
  if (sameWeight && lr != null && reps > lr) return `+${reps - lr} rep${reps - lr > 1 ? "s" : ""}`;
  return null;
}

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
function rampCandidates(exs: SEx[]): SEx[] {
  return exs.filter((e) => !e.skill && !e.skipped && !isBellLift(e.name) && !isTimed(e) && !(e.last && rampKg(e) == null));
}

type RampState = { liftId: string | null; ticks: boolean[] };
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
 */
function RampUpCard({ sessionId, choices, units }: { sessionId: string; choices: SEx[]; units: Units }) {
  const [st, setSt] = useState<RampState>({ liftId: null, ticks: [false, false, false] });
  const [loaded, setLoaded] = useState(false);
  const [open, setOpen] = useState(true);
  useEffect(() => {
    const v = loadRamp(sessionId);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read once from browser storage after mount
    setSt(v); setOpen(!v.ticks.every(Boolean)); setLoaded(true);
  }, [sessionId]);
  const save = (next: RampState) => {
    setSt(next);
    try { localStorage.setItem(rampKey(sessionId), JSON.stringify(next)); } catch { /* storage unavailable */ }
  };
  const lift = choices.find((c) => c.id === st.liftId) ?? null;
  const rows = lift ? rampRows(lift, units) : [];
  const done = lift ? st.ticks.slice(0, rows.length).filter(Boolean).length : 0;
  const all = !!lift && done === rows.length;
  const pick = (id: string) => save({ liftId: id, ticks: [false, false, false] });
  const tick = (i: number) => {
    const ticks = st.ticks.map((v, j) => (j === i ? !v : v));
    save({ ...st, ticks });
    if (ticks.slice(0, rows.length).every(Boolean)) setOpen(false);
  };
  if (!loaded) return null;

  return (
    <div className="card" style={{ padding: "4px 16px", background: "var(--tint-ember-soft)" }}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}
        style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, width: "100%", minHeight: 60, background: "none", border: 0, padding: 0, cursor: "pointer", font: "inherit", textAlign: "left" }}>
        <span style={{ display: "flex", flexDirection: "column" }}>
          <span style={{ fontSize: 19, fontWeight: 700, color: "var(--rust)" }}>Ramp up</span>
          {lift ? <span style={{ fontSize: 16, fontWeight: 600, color: "var(--navy)" }}>{lift.name}</span> : null}
        </span>
        <span style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 16, fontWeight: 600, color: all ? "var(--jade)" : "var(--muted)" }}>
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
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                <p className="cap" style={{ margin: 0 }}>Light and easy. Not logged.</p>
                <button type="button" className="pill" onClick={() => save({ liftId: null, ticks: [false, false, false] })}>Change lift</button>
              </div>
            </>
          )}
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

function ExerciseCard({ ex, units, sessionId, role, lastHeavyName, onMoveAfter, onSwap, onSkip, onPatch, onPress, onAddSet }: {
  ex: SEx; units: Units; sessionId: string;
  /** Balance work's place in today's order (Bosu, Turkish Get-Up). */
  role: Role; lastHeavyName: string | null; onMoveAfter?: () => void;
  onSwap: () => void;
  onSkip: () => void;
  onPatch: (exId: string, setId: string, patch: Partial<SSet>) => void;
  /** A finger went down on a set button: hold off moving to the next lift. */
  onPress: () => void;
  onAddSet: (s: SSet) => void;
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
    const kg = wStr ? toKg(Number(wStr), units) : null;
    const reps = rStr ? Number(rStr) : null;
    const done = !s.done;
    if (done) setVals({ ...vals, [s.id]: { w: wStr, r: rStr } });
    if (done && beat(kg, reps, lastFor(s), units)) { setFlash(s.id); setTimeout(() => setFlash((f) => (f === s.id ? null : f)), 1400); }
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
        <span className="lab" style={{ fontSize: 15, textAlign: "center" }}>{ex.skill ? "" : unit(units)}</span>
        <span className="lab" style={{ fontSize: 15, textAlign: "center" }}>{ex.skill ? "Secs held" : "Reps"}</span>
        <span />
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {ex.sets.map((s) => {
          const v = vals[s.id] ?? { w: "", r: "" };
          const ph = placeholder(s);
          const active = s.id === current;
          const won = s.done ? beat(s.weight_kg, s.reps, lastFor(s), units) : null;
          return (
            <div key={s.id} className={flash === s.id ? "beat-flash" : undefined} style={{ display: "grid", gridTemplateColumns: "32px minmax(0,1fr) minmax(0,1fr) 44px", gap: 8, alignItems: "center", position: "relative", borderRadius: 12 }}>
              <span className="num" style={{ color: active ? "var(--rust)" : "var(--muted)" }}>{s.set_no}</span>
              {won ? <span className="beat-badge" aria-label={`Beat last time by ${won}`}>{won}</span> : null}
              {ex.skill ? <span /> : (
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
      <button type="button" className="btn2" style={{ marginTop: 12, width: "100%" }}
        onClick={() => {
          const s = { id: uuid(), set_no: Math.max(0, ...ex.sets.map((z) => z.set_no)) + 1 };
          onAddSet({ ...s, weight_kg: null, reps: null, done: false });
          setVals((p) => ({ ...p, [s.id]: { w: "", r: "" } }));
          void enqueue({ a: "addSet", sessionId, seId: ex.id, setId: s.id, setNo: s.set_no });
        }}>
        + Add set
      </button>
    </div>
  );
}

/** Tap order is deliberate: Done, Hard, Failed, Easy, then back to Done. */
const NEXT_EFFORT: Record<SetEffort | "none", SetEffort | null> = { none: "hard", hard: "failed", failed: "easy", easy: null };
const EFFORT_LOOK: Record<SetEffort, { style: CSSProperties; word: string; icon: ReactNode }> = {
  hard: { style: { background: "#D96B29", borderColor: "#D96B29", color: "#fff" }, word: "#D96B29", icon: <IconFlame size={20} /> },
  failed: { style: { background: "#B0401D", borderColor: "#B0401D", color: "#fff" }, word: "#B0401D", icon: <IconX size={18} /> },
  easy: { style: { background: "var(--surface)", borderColor: "var(--check-line)", color: "var(--muted)" }, word: "var(--muted)", icon: <IconSmile size={20} /> },
};
const LONG_PRESS_MS = 500;

/** Set tick that also rates effort: tap cycles, a long press un-ticks. */
/** Small blue cloud on a set's tick: this set is saved on the phone and not on the server yet. */
function QueuedBadge() {
  return (
    <span aria-hidden="true" style={{
      position: "absolute", right: -7, top: -7, width: 24, height: 24, borderRadius: 12, background: "var(--kingfisher)", border: "2px solid var(--surface)",
      display: "flex", alignItems: "center", justifyContent: "center", color: "#fff", pointerEvents: "none",
    }}>
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M7 18a4.6 4.4 0 0 1 0-9 5 4.5 0 0 1 11 2h1a3.5 3.5 0 0 1 0 7h-1" /><path d="M9 15l3-3 3 3" /><path d="M12 12v9" /></svg>
    </span>
  );
}

function EffortTick({ set: s, queued, onTap, onUntick, onPress }: { set: SSet; queued?: boolean; onTap: () => void; onUntick: () => void; onPress: () => void }) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const from = useRef({ x: 0, y: 0 });
  const held = useRef(false);
  const stop = () => { if (timer.current) clearTimeout(timer.current); timer.current = null; };
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const look = s.done && s.effort ? EFFORT_LOOK[s.effort] : null;
  const next = s.done ? NEXT_EFFORT[s.effort ?? "none"] : null;
  const label = (!s.done ? `Set ${s.set_no} not done. Tap for done`
    : `Set ${s.set_no} ${s.effort ?? "done"}. Tap ${next ? `for ${next}` : "to clear the rating"}, hold to untick`) + (queued ? ". Waiting to sync" : "");
  return (
    <button type="button" className={`chk${s.done ? " on" : ""}`} aria-label={label}
      style={{ ...look?.style, position: "relative", touchAction: "manipulation", userSelect: "none", WebkitUserSelect: "none", WebkitTouchCallout: "none" }}
      onPointerDown={(e) => {
        stop();
        held.current = false;
        if (!e.isPrimary || e.button !== 0) return;
        onPress();
        if (!s.done) return;
        from.current = { x: e.clientX, y: e.clientY };
        timer.current = setTimeout(() => { timer.current = null; held.current = true; onUntick(); }, LONG_PRESS_MS);
      }}
      onPointerMove={(e) => { if (Math.hypot(e.clientX - from.current.x, e.clientY - from.current.y) > 10) stop(); }}
      onPointerUp={stop} onPointerCancel={stop} onPointerLeave={stop}
      onContextMenu={(e) => e.preventDefault()}
      onClick={(e) => {
        // The click that ends a long press isn't a tap (keyboard clicks have detail 0).
        if (held.current && e.detail !== 0) { held.current = false; return; }
        onTap();
      }}>
      {look ? look.icon : s.done ? <IconCheck size={18} /> : null}
      {queued ? <QueuedBadge /> : null}
    </button>
  );
}
