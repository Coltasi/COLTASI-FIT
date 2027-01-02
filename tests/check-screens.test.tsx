// @vitest-environment jsdom
// The check-in screens: what the headline says, what each tap saves, and what carries over.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { eveningCall, eveningOpen, eveningScore, morningCall, morningOpen, stepStreak } from "@/lib/check-call";
import { sleepSignal, type Night } from "@/lib/coach-signals";
import type { CheckInRow } from "@/lib/mind";

const h = vi.hoisted(() => ({ ops: [] as Record<string, unknown>[], push: vi.fn(), reflects: 0, habits: [] as unknown[][], fail: false }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: h.push, refresh: vi.fn(), replace: vi.fn() }) }));
vi.mock("@/lib/offline/outbox", () => ({ enqueue: async (op: Record<string, unknown>) => { if (h.fail) throw new Error("full"); h.ops.push(op); }, flushMe: async () => true }));
vi.mock("@/lib/offline/me", () => ({ REFLECT_EVENT: "r", holdWake: async () => {}, wantReflect: async () => {}, runReflects: async () => { h.reflects++; } }));
vi.mock("@/lib/offline/use-sync", () => ({ useSync: () => ({ items: [], online: true }) }));
vi.mock("@/app/(app)/mind/habits/actions", () => ({ logHabit: async (...a: unknown[]) => { h.habits.push(a); return {}; } }));
import { MorningCheck } from "@/app/(app)/checkin/morning-check";
import { EveningCheck } from "@/app/(app)/checkin/evening-check";

const T = "2027-01-02";
const n = (night_of: string, hours: number, wake_feeling: string | null = "rested"): Night => ({ night_of, hours, wake_feeling, flags: [] });
const week = [n("2026-12-25", 8), n("2026-12-26", 7.7), n("2026-12-27", 7), n("2026-12-28", 8.7), n("2026-12-29", 7.5), n("2026-12-30", 7.2), n("2026-12-31", 7.9)];
const short = [...week, n("2027-01-01", 4.4, null)], good = [...week, n("2027-01-01", 7.8, null)];
const check = (day: string, over: Partial<CheckInRow> = {}): CheckInRow => ({ day, mood: 8, energy: 8, anxiety: 2, depression: 1, appetite: 5, sex_drive: 5, breathwork: false, journaling: true, side_effects: [], notes: null, ...over });
const tap = (name: string | RegExp) => fireEvent.click(screen.getByRole("radio", { name }));
const press = async (name: string | RegExp) => { await act(async () => { fireEvent.click(screen.getByRole("button", { name })); }); };
const wait = () => act(async () => { await vi.advanceTimersByTimeAsync(700); });

beforeEach(() => {
  vi.useFakeTimers();
  h.ops.length = 0; h.habits.length = 0; h.reflects = 0; h.fail = false; h.push.mockClear();
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("morning headline", () => {
  it("compares last night with the nights before it", () => {
    expect(morningOpen(short, T)).toMatchObject({ title: "4h 24m", line: "3h 19m less than your usual" });
    expect(morningOpen(week, T).title).toBe("Good morning");
    expect(morningOpen([n("2027-01-01", 7.5)], T).line).toBe("Asleep");
  });
  it("never tells you to push when the Coach's sleep rule says ease", () => {
    for (const nights of [short, good]) for (const wake of ["energetic", "rested", "groggy", "tired", "exhausted", null]) for (const body of ["good", "sore", "sick", "other"] as const) for (const mood of [1, 3, 5]) {
      const c = morningCall({ nights, today: T, wake, body, mood });
      const s = sleepSignal(nights.map((x) => (x.night_of === "2027-01-01" && wake ? { ...x, wake_feeling: wake } : x)), T);
      if (s.call === "ease" || body !== "good") expect(c.title).not.toMatch(/push|planned/i);
      expect(c.line).not.toMatch(/null|undefined/);
    }
    expect(morningCall({ nights: good, today: T, wake: "rested", body: "good", mood: 4 }).title).toBe("Good to push");
    expect(morningCall({ nights: good, today: T, wake: "rested", body: "sick", mood: 5 }).title).toBe("Rest today");
    expect(morningCall({ nights: [], today: T, wake: "tired", body: "good", mood: 3 }).title).toBe("Go easy today");
  });
});

describe("evening headline", () => {
  const base = { day: "2027-01-01", steps: 6200, streak: 0, trained: null, proteinHit: false };
  it("leads with the best true thing and stays honest on a quiet day", () => {
    expect(eveningOpen(base)).toMatchObject({ eyebrow: "Friday", title: "Quiet day" });
    expect(eveningOpen({ ...base, steps: 10855, streak: 7 }).title).toBe("7 in a row");
    expect(eveningOpen({ ...base, steps: 10855, streak: 7, trained: "Push" })).toMatchObject({ title: "Workout done", line: "Push, 10,855 steps" });
    expect(eveningOpen({ ...base, steps: null }).line).not.toMatch(/null/);
  });
  it("only counts a streak that includes the day itself", () => {
    const m = new Map([["2026-12-30", 12000], ["2026-12-31", 11000], ["2027-01-01", 9000]]);
    expect(stepStreak(m, "2027-01-01")).toBe(0);
    expect(stepStreak(m, "2026-12-31")).toBe(2);
  });
  it("closes on what you said", () => {
    expect(eveningCall("2027-01-01", { enjoyed: 3, connected: 2, spoke_up: 4, stress: 2 })).toMatchObject({ title: "Sleep first tonight", line: "Stress got to you, but you spoke up for what you wanted." });
    expect(eveningCall("2027-01-01", { enjoyed: 4, connected: 4, spoke_up: 4, stress: 4 }).title).toBe("That was a good day");
    expect(eveningScore({ enjoyed: 4, connected: 2, spoke_up: null, stress: null })).toBe(3);
  });
});

describe("morning screen", () => {
  const stack = [{ id: "a", name: "Creatine", sub: "", kind: "supplement" as const, done: false }, { id: "b", name: "Electrolytes", sub: "", kind: "supplement" as const, done: true }];
  it("saves once, carries over what it doesn't ask, and ticks only what's left", async () => {
    render(<MorningCheck today={T} nights={short} checks={[check("2027-01-01", { anxiety: 4 })]} stack={stack} />);
    tap("Tired"); await wait(); tap("3"); await wait(); tap("2"); await wait();
    expect(h.ops).toHaveLength(0);
    tap("All good"); await wait();
    expect(h.ops).toHaveLength(1);
    expect(h.ops[0]).toMatchObject({ a: "morning", day: T, sleep: null, wake: { night: "2027-01-01", wake_feeling: "tired" }, mind: { mood: 6, energy: 4, anxiety: 4, depression: 1, appetite: 5, sex_drive: 5, sick: false, pain_areas: [], body_note: null } });
    await press("Took them all");
    expect(h.ops.slice(1)).toEqual([{ a: "tick", itemId: "a", day: T, on: true }]);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Go easy today");
    await press("Done");
    expect(h.push).toHaveBeenCalledWith("/");
    expect(h.ops).toHaveLength(2);
  });
  it("keeps sore even with no note, and reads the area from a note", async () => {
    render(<MorningCheck today={T} nights={good} checks={[]} stack={[]} />);
    tap("Rested"); await wait(); tap("4"); await wait(); tap("4"); await wait(); tap("Sore"); await wait();
    expect(h.ops).toHaveLength(0);
    await press("Next");
    expect(h.ops[0]).toMatchObject({ mind: { pain_areas: ["other"], sick: false, body_note: null } });
    await press("Change my answers"); tap("Rested"); await wait(); tap("4"); await wait(); tap("4"); await wait();
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "left knee" } });
    await press("Next");
    expect(h.ops[1]).toMatchObject({ mind: { pain_areas: ["knee"], body_note: "left knee" } });
  });
  it("keeps something else going on as a note, never as pain", async () => {
    render(<MorningCheck today={T} nights={short} checks={[]} stack={[]} />);
    tap("Tired"); await wait(); tap("3"); await wait(); tap("3"); await wait(); tap("Other"); await wait();
    expect(screen.getByRole("button", { name: "Add a few words" })).toHaveProperty("disabled", true);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Up all night, my back hurts to think about it" } });
    await press("Next");
    expect(h.ops[0]).toMatchObject({ mind: { sick: false, pain_areas: [], body_note: "Up all night, my back hurts to think about it" } });
    expect(screen.getByText("Short night. You've got a lot going on. Rest counts.")).toBeTruthy();
  });
  it("opens an earlier Other note as Other", async () => {
    render(<MorningCheck today={T} nights={good} checks={[check(T, { body_note: "Travelling", sick: false, pain_areas: [] })]} stack={[]} />);
    await press("Change my answers"); tap("Rested"); await wait(); tap("4"); await wait(); tap("4"); await wait();
    expect(screen.getByRole("radio", { name: "Other" }).getAttribute("aria-checked")).toBe("true");
  });
  it("opens finished, saves nothing untouched, and keeps an older in-between score", async () => {
    render(<MorningCheck today={T} nights={good} checks={[check(T, { mood: 7, journaling: true })]} stack={[]} />);
    expect(screen.getByRole("button", { name: "Done" })).toBeTruthy();
    await press("Change my answers"); tap("Energetic"); await wait(); tap("4"); await wait(); tap("4"); await wait(); tap("All good"); await wait();
    expect(h.ops[0]).toMatchObject({ mind: { mood: 7, journaling: true } });
  });
  it("stays put when the phone can't store it", async () => {
    render(<MorningCheck today={T} nights={good} checks={[]} stack={[]} />);
    tap("Rested"); await wait(); tap("4"); await wait(); tap("4"); await wait();
    h.fail = true; tap("All good"); await wait();
    expect(screen.getByRole("alert").textContent).toMatch(/couldn't store/);
    expect(screen.getByText("Anything off?")).toBeTruthy();
  });
});

describe("evening screen", () => {
  const days = Array.from({ length: 7 }, (_, i) => ({ day: `2026-12-${26 + i}`.replace("2026-12-32", "2027-01-01"), steps: 11000, trained: null, row: null }));
  const habit = (id: string, name: string, kind: "build" | "cut") => ({ id, name, kind, line: null, source: null, created_on: "2026-12-27", done: {} });
  it("saves each tap and note, then habits, and asks the Coach once", async () => {
    render(<EveningCheck days={days} streak={7} proteinHit habits={[habit("s", "Spanish", "build"), habit("g", "Games", "cut")]} />);
    tap("Mostly"); await wait();
    await press("Add a note");
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Called my brother" } });
    tap("A little"); await wait();
    expect(screen.getByText("Connect with someone?")).toBeTruthy();
    await press("Next");
    tap("Yes"); await wait(); tap("Shaky"); await wait();
    expect(h.ops).toEqual([
      { a: "evening", day: "2027-01-01", field: "enjoyed", value: 3 }, { a: "evening", day: "2027-01-01", field: "connected", value: 2 },
      { a: "eveningNote", day: "2027-01-01", field: "connected", note: "Called my brother" },
      { a: "evening", day: "2027-01-01", field: "spoke_up", value: 4 }, { a: "evening", day: "2027-01-01", field: "stress", value: 2 },
    ]);
    expect(h.reflects).toBe(1);
    await act(async () => { fireEvent.click(screen.getAllByRole("button", { name: "Yes" })[0]); });
    expect(h.habits).toEqual([["s", "2027-01-01", true]]);
    await press("Finish the day");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Sleep first tonight");
    await press("Done");
    expect(h.reflects).toBe(1);
  });
  it("shows support, not a pep line, when a note is worrying", async () => {
    const row = { day: "2027-01-01", enjoyed: 1, connected: 1, spoke_up: 1, stress: 1, stress_note: "better off without me" };
    render(<EveningCheck days={days.map((d, i) => (i === 6 ? { ...d, row } : d))} streak={0} proteinHit={false} habits={[]} />);
    expect(screen.getByText("Talk to someone today")).toBeTruthy();
    expect(screen.queryByText(/starts clean/)).toBeNull();
  });
});
