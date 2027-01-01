// The server side: each change is applied once, in order, and bad input can't corrupt the log.
import { beforeEach, describe, expect, it, vi } from "vitest";

type Call = { table: string; verb: string; payload?: Record<string, unknown>; filters: Record<string, unknown> };
const h = vi.hoisted(() => ({ calls: [] as Call[], seen: new Set<string>(), failOn: "" }));

/** A stand-in database that records what was asked of it. */
function fakeDb() {
  return {
    from(table: string) {
      const call: Call = { table, verb: "select", filters: {} };
      const result = () => {
        h.calls.push(call);
        if (table === "sync_ops") {
          if (call.verb === "insert") h.seen.add(String(call.payload!.id));
          return { data: h.seen.has(String(call.filters.id)) ? { id: call.filters.id } : null, error: null };
        }
        return { data: null, error: call.filters.id === h.failOn ? { message: "database busy" } : null };
      };
      const q: Record<string, unknown> = {
        eq: (k: string, v: unknown) => { call.filters[k] = v; return q; },
        is: (k: string, v: unknown) => { call.filters[k] = v; return q; },
        ilike: (k: string, v: unknown) => { call.filters[k] = v; return q; },
        limit: () => q,
        maybeSingle: async () => result(),
        then: (done: (r: unknown) => unknown) => Promise.resolve(result()).then(done),
      };
      for (const verb of ["insert", "update", "delete", "upsert"]) q[verb] = (payload: Record<string, unknown>) => { call.verb = verb; call.payload = payload; return q; };
      q.select = () => q;
      return q;
    },
  };
}
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => fakeDb() }));
vi.mock("@/lib/supabase/user", () => ({ currentUser: async () => ({ id: "me", email: null }) }));
vi.mock("@/lib/tz", () => ({ getTz: async () => "Europe/Madrid" }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

import { POST } from "@/app/api/sync/route";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const send = async (...ops: [number, object][]) =>
  (await POST(new Request("http://x/api/sync", { method: "POST", body: JSON.stringify({ ops: ops.map(([n, op]) => ({ opId: id(n), op })) }) }))).json();
const writes = () => h.calls.filter((c) => c.table !== "sync_ops" && c.verb !== "select");
const set = (n: number, extra: object = {}) => ({ a: "set", sessionId: id(1), setId: id(n), kg: 60, reps: 8, done: true, at: "2026-12-01T09:00:00Z", ...extra });

beforeEach(() => { h.calls.length = 0; h.seen.clear(); h.failOn = ""; });

describe("server sync", () => {
  it("applies a change once even if the phone sends it twice", async () => {
    await send([100, set(2)]);
    await send([100, set(2)]);
    expect(writes()).toHaveLength(1);
  });

  it("stops at the first failure so nothing lands out of order", async () => {
    h.failOn = id(3);
    const res = await send([101, set(2)], [102, set(3)], [103, set(4)]);
    expect(res.results.map((r: { opId: string }) => r.opId)).toEqual([id(101)]);
    expect(res.error).toBe("database busy");
    expect(writes()).toHaveLength(2);
  });

  it("clamps silly numbers", async () => {
    await send([104, set(2, { kg: 99999, reps: -4 })]);
    expect(writes()[0].payload).toMatchObject({ weight_kg: 1000, reps: 0 });
  });

  it("unticking a set also clears how hard it felt", async () => {
    await send([105, set(2, { done: false })]);
    expect(writes()[0].payload).toMatchObject({ done: false, done_at: null, effort: null });
  });

  it("discard can never delete a finished workout", async () => {
    await send([106, { a: "discard", sessionId: id(1) }]);
    expect(writes()[0]).toMatchObject({ verb: "delete", filters: { id: id(1), status: "in_progress", edit_snapshot: null } });
  });

  it("drops a malformed change instead of letting it block the queue", async () => {
    const res = await send([107, set(2, { setId: "nope" })], [108, set(3)]);
    expect(res.results).toMatchObject([{ rejected: "bad id" }, { ok: true }]);
  });
});

describe("fiber and eating out", () => {
  const entry = { id: id(50), day: new Date().toISOString().slice(0, 10), name: "Dinner", kcal: 1100, protein_g: 64, carbs_g: 77, fat_g: 58, portion: null, at: new Date().toISOString() };
  const label = { kcal: 100, protein_g: 1, carbs_g: 1, fat_g: 1, baseG: 100, packG: null };
  it("saves where a meal was and its fiber", async () => {
    await send([300, { a: "food", entry: { ...entry, source: "out", place: " Can Pepe ", fiber_g: 8 }, savedId: null, amount: null, save: null }]);
    expect(writes()[0].payload).toMatchObject({ source: "out", place: "Can Pepe", fiber_g: 8 });
  });
  it("saves a dish with its ingredients", async () => {
    await send([302, { a: "food", entry: { ...entry, source: "manual" }, savedId: null, amount: null, save: { id: id(52), label, amount: 1, recipe: [{ name: "Oats", label, amount: 40, savedId: null }] } }]);
    expect(writes().find((c) => c.table === "saved_foods")!.payload).toMatchObject({ recipe: [{ name: "Oats", amount: 40 }] });
  });
  it("saves a new food without logging it", async () => {
    await send([303, { a: "savedPut", id: id(53), name: "Baking powder", label: { ...label, fiber_g: 0 }, amount: 11, at: entry.at }]);
    expect(writes().map((c) => c.table)).toEqual(["saved_foods"]);
    expect(writes()[0].payload).toMatchObject({ id: id(53), name: "Baking powder", fiber_g: 0, last_amount: 11 });
  });
  it("never wipes a saved food's fiber when an older app sends the label", async () => {
    await send([301, { a: "food", entry: { ...entry, source: "saved" }, savedId: null, amount: 1, save: { id: id(51), label, amount: 1 } }]);
    expect(writes().find((c) => c.table === "saved_foods")!.payload).not.toHaveProperty("fiber_g");
  });
});
