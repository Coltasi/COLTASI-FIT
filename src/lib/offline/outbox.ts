"use client";

import { KV, OUTBOX, kvDel, kvGet, kvKeys, kvSet, req, tx } from "./idb";
import { applyOp } from "./reducer";
import { applyFoodOp, type FoodKit } from "./food-state";
import { applyMeOp, type MeKit } from "./me-state";
import { isFoodOp, isMeOp, opSession, opSetId, type LiveProps, type Op, type QueuedOp, type Snapshot } from "./types";

/**
 * The offline outbox. Every change made while logging is written to the phone first (with the
 * saved copy of the workout, in one step), then sent to the server in order. An item is deleted
 * only after the server confirms it. Nothing is ever dropped because the signal is bad.
 */

export type SyncState = {
  ready: boolean;
  items: QueuedOp[];
  /** idle: nothing to do. syncing: sending now. waiting: no signal, will retry. failed: the server said no, will retry. */
  phase: "idle" | "syncing" | "waiting" | "failed";
  error: string | null;
  /** When the queue last emptied after a sync (drives the brief "All synced"). */
  syncedAt: number | null;
  /** Sets with a change still on the phone only. */
  pendingSets: Set<string>;
};

let state: SyncState = { ready: false, items: [], phase: "idle", error: null, syncedAt: null, pendingSets: new Set() };
const listeners = new Set<() => void>();
const set = (patch: Partial<SyncState>) => {
  state = { ...state, ...patch };
  if (patch.items) state.pendingSets = new Set(patch.items.map((q) => opSetId(q.op)).filter((x): x is string => !!x));
  listeners.forEach((l) => l());
};
export const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const getState = () => state;
const SERVER_STATE: SyncState = state;
export const getServerState = () => SERVER_STATE;

export function uuid(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  const b = (globalThis.crypto as Crypto).getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

const snapKey = (sessionId: string) => `snap:${sessionId}`;

async function readAll(): Promise<QueuedOp[]> {
  return tx([OUTBOX], "readonly", (t) => req(t.objectStore(OUTBOX).getAll() as IDBRequest<QueuedOp[]>));
}

let loading: Promise<void> | null = null;
/** Loads the queue from the phone. Safe to call often. */
export function load(): Promise<void> {
  if (typeof indexedDB === "undefined") return Promise.resolve();
  if (!loading) {
    loading = readAll().then((items) => {
      set({ ready: true, items: items.sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0)) });
      ensureRunner();
      if (items.length) kick();
    }).catch((e) => {
      loading = null;
      console.error("Offline storage unavailable", e);
      set({ ready: true });
    });
  }
  return loading;
}

/**
 * Saves a change on the phone (and applies it to the saved workout copy in the same write), then
 * starts a sync. Resolves once it's safely stored.
 */
export async function enqueue(op: Op, opts: { dropKey?: string } = {}): Promise<void> {
  await load();
  const q: QueuedOp = { opId: uuid(), op, createdAt: Date.now() };
  const sid = opSession(op);
  const seq = await tx([OUTBOX, KV], "readwrite", async (t) => {
    const key = await req(t.objectStore(OUTBOX).add(q));
    if (sid) {
      const kv = t.objectStore(KV);
      const snap = await req(kv.get(snapKey(sid)) as IDBRequest<Snapshot | undefined>);
      if (snap) {
        const next = applyOp(snap, op);
        if (next) kv.put(next, snapKey(sid));
        else kv.delete(snapKey(sid));
      }
    }
    if (isFoodOp(op)) {
      const kv = t.objectStore(KV);
      const food = await req(kv.get(FOOD_KEY) as IDBRequest<FoodKit | undefined>);
      if (food) kv.put(applyFoodOp(food, op), FOOD_KEY);
    }
    if (isMeOp(op) || op.a === "skipDay" || op.a === "undoSkipDay") {
      const kv = t.objectStore(KV);
      const me = await req(kv.get(ME_KEY) as IDBRequest<MeKit | undefined>);
      if (me) kv.put(applyMeOp(me, op), ME_KEY);
    }
    // Something this change replaces (a held photo), removed in the same write.
    if (opts.dropKey) t.objectStore(KV).delete(opts.dropKey);
    return Number(key);
  });
  set({ items: [...state.items, { ...q, seq }], phase: state.phase === "failed" ? "failed" : state.phase });
  kick();
}

export const FOOD_KEY = "food";
export const getFoodKit = () => kvGet<FoodKit>(FOOD_KEY);

/** Saves a fresh food copy from the server, with any unsent food changes applied on top. */
export async function saveFoodKit(kit: FoodKit): Promise<void> {
  await load();
  await tx([OUTBOX, KV], "readwrite", async (t) => {
    const items = (await req(t.objectStore(OUTBOX).getAll() as IDBRequest<QueuedOp[]>)).sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0));
    let next = kit;
    for (const q of items) if (isFoodOp(q.op)) next = applyFoodOp(next, q.op);
    t.objectStore(KV).put(next, FOOD_KEY);
  });
}

export const ME_KEY = "me";
export const getMeKit = () => kvGet<MeKit>(ME_KEY);

/** Saves a fresh copy of check-ins, sleep, steps and so on, with any unsent changes applied on top. */
export async function saveMeKit(kit: MeKit): Promise<void> {
  await load();
  await tx([OUTBOX, KV], "readwrite", async (t) => {
    const items = (await req(t.objectStore(OUTBOX).getAll() as IDBRequest<QueuedOp[]>)).sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0));
    let next = kit;
    for (const q of items) next = applyMeOp(next, q.op);
    t.objectStore(KV).put(next, ME_KEY);
  });
}

const pendingMe = () => state.items.filter((q) => isMeOp(q.op) || q.op.a === "skipDay" || q.op.a === "undoSkipDay");

/** Sends queued check-ins, sleep, steps and so on now and waits briefly. True when none are left on the phone. */
export async function flushMe(): Promise<boolean> {
  await load();
  if (!pendingMe().length) return true;
  if (navigator.onLine === false) return false;
  kick();
  for (let i = 0; i < 32 && pendingMe().length; i++) {
    await new Promise((r) => setTimeout(r, 250));
    if (state.phase === "waiting" || state.phase === "failed") break;
  }
  return !pendingMe().length;
}

export const pendingFood = () => state.items.filter((q) => isFoodOp(q.op));

/** Sends queued food changes now and waits briefly. True when none are left on the phone. */
export async function flushFood(): Promise<boolean> {
  await load();
  if (!pendingFood().length) return true;
  if (navigator.onLine === false) return false;
  kick();
  for (let i = 0; i < 32 && pendingFood().length; i++) {
    await new Promise((r) => setTimeout(r, 250));
    if (state.phase === "waiting" || state.phase === "failed") break;
  }
  return !pendingFood().length;
}

/** Saves a fresh copy of a workout (from the server, or a new one started on the phone), with any unsent changes applied on top. */
export async function saveSnapshot(props: LiveProps, opts: { finished?: boolean } = {}): Promise<Snapshot> {
  await load();
  const sid = props.session.id;
  let snap: Snapshot | null = { props, finished: opts.finished, savedAt: Date.now() };
  for (const q of state.items) if (opSession(q.op) === sid && snap) snap = applyOp(snap, q.op);
  if (!snap) { await kvDel(snapKey(sid)); return { props, finished: true, savedAt: Date.now() }; }
  await kvSet(snapKey(sid), snap);
  return snap;
}

export const getSnapshot = (sessionId: string) => kvGet<Snapshot>(snapKey(sessionId));
export const pendingFor = (sessionId: string) => state.items.filter((q) => opSession(q.op) === sessionId);

/** The workout still open on this phone (not finished, not discarded), if any. */
export async function openSnapshot(): Promise<Snapshot | null> {
  const keys = (await kvKeys()).filter((k) => k.startsWith("snap:"));
  let best: Snapshot | null = null;
  for (const k of keys) {
    const s = await kvGet<Snapshot>(k);
    if (s && !s.finished && !s.props.session.editing && (!best || s.savedAt > best.savedAt)) best = s;
  }
  return best;
}

/* ---------------- Sync runner ---------------- */

const BATCH = 25;
const TIMEOUT_MS = 20_000;
const RETRY_MS = [5_000, 15_000, 30_000, 60_000];
let running = false;
let again = false;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let failures = 0;
let runnerOn = false;

function ensureRunner() {
  if (runnerOn || typeof window === "undefined") return;
  runnerOn = true;
  window.addEventListener("online", () => kick());
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") kick(); });
  // A safety net for phones that never fire "online" (weak signal comes and goes).
  setInterval(() => { if (state.items.length) kick(); }, 30_000);
}

function scheduleRetry() {
  if (retryTimer) clearTimeout(retryTimer);
  const ms = RETRY_MS[Math.min(failures, RETRY_MS.length - 1)];
  failures++;
  retryTimer = setTimeout(() => { retryTimer = null; kick(); }, ms);
}

/** Starts a sync now (or right after the one in progress). */
export function kick() {
  if (typeof window === "undefined") return;
  if (running) { again = true; return; }
  void run();
}

async function run() {
  running = true;
  again = false;
  try {
    const locks = (navigator as Navigator & { locks?: LockManager }).locks;
    // One tab at a time sends, so two open windows never send the same change twice at once.
    if (locks) await locks.request("coltasi-sync", { ifAvailable: true }, async (lock) => { if (lock) await drain(); });
    else await drain();
  } finally {
    running = false;
    if (again) kick();
  }
}

async function drain() {
  while (true) {
    const items = (await readAll()).sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0));
    set({ items });
    if (!items.length) {
      failures = 0;
      if (state.phase === "syncing" || state.phase === "failed" || state.phase === "waiting") {
        set({ phase: "idle", error: null, syncedAt: Date.now() });
        window.dispatchEvent(new Event("coltasi:synced"));
        void cleanup();
      }
      return;
    }
    if (typeof navigator !== "undefined" && navigator.onLine === false) { set({ phase: "waiting" }); return; }
    set({ phase: "syncing" });
    const batch = items.slice(0, BATCH);
    let res: Response;
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), TIMEOUT_MS);
    try {
      res = await fetch("/api/sync", {
        method: "POST", credentials: "same-origin", redirect: "manual", signal: ctl.signal,
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ops: batch.map(({ opId, op, createdAt }) => ({ opId, op, createdAt })) }),
      });
    } catch {
      // No signal, or it timed out. Everything stays on the phone.
      clearTimeout(t);
      set({ phase: "waiting" });
      scheduleRetry();
      return;
    } finally {
      clearTimeout(t);
    }
    if (res.type === "opaqueredirect" || res.status === 401) {
      set({ phase: "failed", error: "Sign in again to sync. Your changes are safe on this phone." });
      scheduleRetry();
      return;
    }
    const body = (await res.json().catch(() => null)) as { results?: { opId: string; ok?: true; rejected?: string }[]; error?: string | null } | null;
    if (!res.ok || !body?.results) {
      set({ phase: "failed", error: "Couldn't sync yet." });
      scheduleRetry();
      return;
    }
    const done = new Set(body.results.filter((r) => r.ok || r.rejected).map((r) => r.opId));
    for (const r of body.results) if (r.rejected) console.error("A change was rejected by the server", r.opId, r.rejected);
    const seqs = batch.filter((q) => done.has(q.opId)).map((q) => q.seq!);
    if (seqs.length) {
      await tx([OUTBOX], "readwrite", (tr) => { const s = tr.objectStore(OUTBOX); for (const k of seqs) s.delete(k); });
      set({ items: state.items.filter((q) => !done.has(q.opId)) });
    }
    if (body.error) {
      set({ phase: "failed", error: body.error });
      scheduleRetry();
      return;
    }
    failures = 0;
  }
}

/** Drops saved workouts that are finished and fully synced, or that nobody has opened for 3 days. */
async function cleanup() {
  try {
    const keys = (await kvKeys()).filter((k) => k.startsWith("snap:"));
    for (const k of keys) {
      const s = await kvGet<Snapshot>(k);
      const sid = k.slice(5);
      if (!s || pendingFor(sid).length) continue;
      if (s.finished || Date.now() - s.savedAt > 3 * 864e5) await kvDel(k);
    }
  } catch {}
}

/** Sends everything for one workout now and waits. True when nothing for it is left on the phone. */
export async function flushFor(sessionId: string): Promise<boolean> {
  await load();
  if (!pendingFor(sessionId).length) return true;
  kick();
  for (let i = 0; i < 40 && pendingFor(sessionId).length; i++) {
    await new Promise((r) => setTimeout(r, 250));
    if (state.phase === "waiting" || state.phase === "failed") break;
  }
  return !pendingFor(sessionId).length;
}
