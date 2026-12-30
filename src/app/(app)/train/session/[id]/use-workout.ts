"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { isAbMove } from "@/lib/library";
import { AB_FINISHER_NAME, type AbMove } from "@/lib/finisher";
import { enqueue } from "@/lib/offline/outbox";
import { liftView } from "@/lib/offline/reducer";
import type { LiveProps, NewLift } from "@/lib/offline/types";
import type { Extra } from "@/lib/muscles";
import type { Owed, SkipReason } from "@/lib/owed";
import { balanceRoles } from "@/lib/placement";
import { isHardSet } from "@/lib/set-effort";
import { isDone, newLift, startingWith, type SEx, type SSet } from "./lift";

/** How long to wait after a rating tap before moving to the next lift. */
const RATE_PAUSE_MS = 2000;

/**
 * Everything that changes during a workout. Each action updates the screen at once and queues the
 * same change in the offline outbox.
 */
export function useWorkout({ session, exercises: initial, candidates, owed: initialOwed, initialOpen }: LiveProps) {
  const router = useRouter();
  const [exs, setExs] = useState(initial);
  const [extras, setExtras] = useState({ warmup_done: session.warmup_done, stretch: !!session.stretch, stretch_done: !!session.stretch_done, finisher_done: session.finisher_done, cooldown_done: session.cooldown_done });
  const [warmup, setWarm] = useState<string | null>(session.warmup);
  const [warmMin, setWarmMin] = useState(session.warmup_min);
  const [openId, setOpenId] = useState<string | null>(() =>
    (initialOpen && initial.some((e) => e.id === initialOpen) ? initialOpen : null) ?? initial.find((e) => !isDone(e))?.id ?? null);
  const [owed, setOwed] = useState(initialOwed);
  // The ab finisher lives here so a core move added from Want more shows straight away.
  const [fin, setFin] = useState<{ on: boolean; moves: AbMove[] }>({ on: session.finisher, moves: session.finisher_moves ?? [] });
  // Opening a workout starts at the top, not wherever the last page was scrolled to.
  useEffect(() => { window.scrollTo(0, 0); }, [session.id]);
  // When a different lift opens, leave the page where it is. Only if the rows collapsing above it
  // pushed the new card off the top of the screen, bring its top back.
  const cardRef = useRef<HTMLDivElement | null>(null);
  const firstOpen = useRef(true);
  useEffect(() => {
    if (firstOpen.current) { firstOpen.current = false; return; }
    const el = cardRef.current;
    if (el && el.getBoundingClientRect().top < 0) el.scrollIntoView({ block: "start" });
  }, [openId]);
  /** Pending move to the next lift after the last rating tap. */
  const advance = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (advance.current) clearTimeout(advance.current); }, []);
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

  const setCount = exs.filter((e) => !e.skill).reduce((n, e) => n + e.sets.filter((z) => z.done).length, 0);

  function skip(ex: SEx, reason: SkipReason | null) {
    setExs((prev) => {
      const next = prev.map((e) => (e.id === ex.id ? { ...e, skipped: reason } : e));
      if (reason) setOpenId(next.find((e) => !isDone(e))?.id ?? null);
      else setOpenId(ex.id);
      return next;
    });
    void enqueue({ a: "skip", sessionId: session.id, seId: ex.id, reason });
  }

  /** Puts new lifts in (replacing one, or after one, or at the end) and queues the change. */
  function placeLifts(lifts: NewLift[], o: { replace?: string | null; afterId?: string | null; owedId?: string | null } = {}) {
    if (!lifts.length) return;
    const views = lifts.map(liftView);
    const base = exs.filter((e) => e.id !== o.replace);
    let at = o.replace ? exs.findIndex((e) => e.id === o.replace) : o.afterId ? base.findIndex((e) => e.id === o.afterId) + 1 : base.length;
    if (at < 0 || at > base.length) at = base.length;
    const next = [...base.slice(0, at), ...views, ...base.slice(at)];
    setExs(next);
    setOpenId(views[0].id);
    void enqueue({ a: "lifts", sessionId: session.id, lifts, replace: o.replace ?? null, owedId: o.owedId ?? null, order: next.map((e) => e.id) });
  }
  /** Makes this move today's one ab finisher. */
  function setAbMove(name: string, dose = "", sets = 3) {
    if (fin.on && fin.moves.length === 1 && fin.moves[0].name.toLowerCase() === name.toLowerCase()) return;
    const moves: AbMove[] = [{ name, dose, sets, done: false }];
    setFin({ on: true, moves });
    setExtras((x) => ({ ...x, finisher_done: false }));
    void enqueue({ a: "finisher", sessionId: session.id, finisher: { name: AB_FINISHER_NAME, moves } });
  }

  /** Want more / the Coach's nudge: a lift for today only. */
  function addExtraLocal(e: Extra, swapOut?: string) {
    if (swapOut) {
      setExs((prev) => prev.map((x) => (x.id === swapOut ? { ...x, skipped: "time" } : x)));
      void enqueue({ a: "skip", sessionId: session.id, seId: swapOut, reason: "time" });
    }
    placeLifts([newLift(candidates, e.name, { sets: e.sets, reps: (e.reps ?? "").slice(0, 20), oneOff: true })]);
  }

  function takeOwed(o: Owed) {
    setOwed((p) => p.filter((x) => x.id !== o.id));
    placeLifts([newLift(candidates, o.name, { oneOff: true })], { owedId: o.id });
  }

  function leaveOwed(o: Owed) {
    setOwed((p) => p.filter((x) => x.id !== o.id));
    void enqueue({ a: "dropOwed", owedId: o.id });
  }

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

  /** The names picked in the swap or add sheet. */
  function applyPicks(s: { mode: "swap" | "add"; ex?: SEx }, names: string[]) {
    if (!names.length) return;
    const typed = [...new Set(names.map((x) => x.trim()).filter(Boolean))].slice(0, 8);
    // A typed ab move goes to the finisher, never into the lift list.
    const ab = typed.find(isAbMove);
    if (ab) setAbMove(ab);
    const picks = typed.filter((n) => !isAbMove(n)).map((n) => newLift(candidates, n, { added: s.mode === "add" && session.kind === "split" }));
    if (!picks.length) return;
    if (s.mode === "swap" && s.ex) {
      if (s.ex.sets.some((z) => z.done)) return; // logged lifts are locked
      placeLifts(picks, { replace: s.ex.id });
    } else placeLifts(picks);
  }

  function toggleExtra(field: keyof typeof extras) {
    const v = !extras[field];
    setExtras({ ...extras, [field]: v });
    void enqueue({ a: "extra", sessionId: session.id, field, value: v });
  }

  function chooseWarmup(k: string) {
    setWarm(k);
    void enqueue({ a: "warmup", sessionId: session.id, warmup: k });
  }

  function changeWarmupMin(m: number) {
    setWarmMin(m);
    void enqueue({ a: "warmupMin", sessionId: session.id, min: m });
  }

  function reorder(next: SEx[]) {
    setExs(next);
    void enqueue({ a: "order", sessionId: session.id, order: next.map((e) => e.id) });
  }

  /** The lift picked for the ramp-up opens straight under it. */
  function startWith(id: string) {
    if (advance.current) clearTimeout(advance.current);
    const next = startingWith(exs, id);
    if (next.some((e, i) => e.id !== exs[i].id)) reorder(next);
    setOpenId(id);
  }

  /** Lifts still to come, dragged into a new order. */
  function dropOrder(order: string[], moved: string) {
    const before = exs.filter((e) => !order.includes(e.id));
    const next = [...before, ...order.map((id) => exs.find((e) => e.id === id)!)];
    if (next.findIndex((e) => e.id === moved) > 0) reorder(next);
    else setExs(next);
  }

  /** Loaded Bosu work goes after the last heavy lift. */
  function moveAfterHeavy(ex: SEx) {
    const rest = exs.filter((e) => e.id !== ex.id);
    const at = rest.findIndex((e) => e.id === lastHeavyId) + 1;
    const next = [...rest.slice(0, at), ex, ...rest.slice(at)];
    reorder(next);
    setOpenId(next.find((e) => !isDone(e) && e.id !== ex.id)?.id ?? null);
  }

  /** A finger went down on a set button: hold off moving to the next lift. */
  function holdAdvance() {
    if (advance.current) clearTimeout(advance.current);
  }

  function addSetLocal(exId: string, s: SSet) {
    setExs((prev) => prev.map((e) => (e.id === exId ? { ...e, sets: [...e.sets, s] } : e)));
  }

  function removeSetLocal(exId: string, setId: string) {
    setExs((prev) => prev.map((e) => (e.id === exId ? { ...e, sets: e.sets.filter((z) => z.id !== setId) } : e)));
  }

  return {
    exs, extras, setExtras, warmup, warmMin, openId, setOpenId, owed, fin, setFin, cardRef,
    roles, lastHeavyId, lastHeavyName, doneCount, skippedCount, hardCount, setCount,
    skip, patchSet, applyPicks, addExtraLocal, takeOwed, leaveOwed, toggleExtra, chooseWarmup,
    changeWarmupMin, dropOrder, moveAfterHeavy, holdAdvance, addSetLocal, removeSetLocal, startWith,
  };
}
