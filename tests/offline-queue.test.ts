// The promise of offline mode: nothing you log is lost, and it is sent in the order you did it.
import "fake-indexeddb/auto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { workout } from "./fixtures";

type Sent = { opId: string; op: { a: string; setId?: string } };
const nav = { onLine: false };
let reply: (ops: Sent[]) => Response;
const sent: Sent[][] = [];

let box: typeof import("@/lib/offline/outbox");
beforeAll(async () => {
  vi.stubGlobal("window", new EventTarget());
  vi.stubGlobal("document", Object.assign(new EventTarget(), { visibilityState: "visible" }));
  vi.stubGlobal("navigator", nav);
  vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit) => {
    const ops = JSON.parse(String(init.body)).ops as Sent[];
    sent.push(ops);
    return reply(ops);
  }));
  box = await import("@/lib/offline/outbox");
});
afterAll(() => { vi.unstubAllGlobals(); });

const set = (setId: string) => ({ a: "set" as const, sessionId: "sess-1", setId, kg: 60, reps: 8, done: true, at: "2026-12-11T09:00:00Z" });
const ok = (ops: Sent[]) => Response.json({ results: ops.map((o) => ({ opId: o.opId, ok: true })), error: null });
const settle = () => new Promise((r) => setTimeout(r, 50));

describe("offline queue", () => {
  it("with no signal, keeps changes and updates the phone's copy of the workout", async () => {
    await box.saveSnapshot(workout());
    await box.enqueue(set("a-s1"));
    await box.enqueue(set("a-s2"));
    await settle();
    expect(box.getState().items).toHaveLength(2);
    expect(sent).toHaveLength(0);
    const snap = await box.getSnapshot("sess-1");
    expect(snap?.props.exercises[0].sets.map((s) => [s.done, s.weight_kg])).toEqual([[true, 60], [true, 60]]);
  });

  it("keeps everything if you've been signed out", async () => {
    nav.onLine = true;
    reply = () => new Response(null, { status: 401 });
    box.kick();
    await settle();
    expect(box.getState().items).toHaveLength(2);
    expect(box.getState().phase).toBe("failed");
  });

  it("removes only what the server confirmed", async () => {
    reply = (ops) => Response.json({ results: [{ opId: ops[0].opId, ok: true }], error: "database busy" });
    box.kick();
    await settle();
    expect(box.getState().items.map((q) => (q.op as { setId: string }).setId)).toEqual(["a-s2"]);
  });

  it("empties the queue, oldest first, once the server is happy", async () => {
    reply = ok;
    await box.enqueue(set("b-s1"));
    await settle();
    expect(box.getState().items).toHaveLength(0);
    expect(sent.at(-1)!.map((o) => o.op.setId)).toEqual(["a-s2", "b-s1"]);
  });
});
