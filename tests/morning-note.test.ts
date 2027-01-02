// What the server stores from a morning check-in, and whether the Coach is asked to react.
import { beforeEach, describe, expect, it, vi } from "vitest";
const h = vi.hoisted(() => ({ rows: [] as Record<string, unknown>[], after: 0 }));
vi.mock("next/server", () => ({ after: () => { h.after++; } }));
vi.mock("@/lib/coach", () => ({ writeCoachRead: async () => {} }));
import { runMeOp } from "@/lib/me-ops";
import { todayIn } from "@/lib/dates";

const supabase = { from: () => ({ upsert: async (r: Record<string, unknown>) => { h.rows.push(r); return { error: null }; } }) };
const save = (sick: boolean, pain_areas: string[], body_note: string | null) => runMeOp({ supabase, userId: "u", tz: "UTC" } as never, {
  a: "morning", day: todayIn("UTC"), sleep: null, wake: null,
  mind: { mood: 6, energy: 6, anxiety: 2, depression: 1, appetite: 5, sex_drive: 5, breathwork: false, journaling: false, sick, pain_areas, body_note },
});

describe("morning note on the server", () => {
  beforeEach(() => { h.rows.length = 0; h.after = 0; });
  it("keeps a note about life with no pain attached, and tells the Coach", async () => {
    await save(false, [], " Up all night ");
    expect(h.rows[0]).toMatchObject({ sick: false, pain_areas: [], body_note: "Up all night" });
    expect(h.after).toBe(1);
  });
  it("stays quiet when all is good", async () => {
    await save(false, [], null);
    expect(h.rows[0]).toMatchObject({ body_note: null });
    expect(h.after).toBe(0);
  });
});
