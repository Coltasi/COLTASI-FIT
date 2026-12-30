// @vitest-environment jsdom
// Pretends to be you in the gym: tap things on the workout screen, check what gets saved.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { SessionView } from "@/app/(app)/train/session/[id]/session-view";
import { WorkoutOptions } from "@/app/(app)/train/session/[id]/workout-options";
import type { Owed } from "@/lib/owed";
import { workout } from "./fixtures";

const h = vi.hoisted(() => ({ ops: [] as Record<string, unknown>[], push: vi.fn(), flush: vi.fn(), save: vi.fn(), cancel: vi.fn(), refresh: vi.fn(), path: "/train", n: 0 }));
const router = { push: h.push, refresh: h.refresh };
vi.mock("next/navigation", () => ({ useRouter: () => router, usePathname: () => h.path }));
vi.mock("@/lib/offline/outbox", () => ({
  enqueue: async (op: Record<string, unknown>) => { h.ops.push(op); },
  uuid: () => `new-${++h.n}`,
  flushFor: h.flush,
}));
vi.mock("@/lib/offline/use-sync", () => ({ useSync: () => ({ items: [], pendingSets: new Set(), online: true, ready: true, phase: "idle" }) }));
vi.mock("@/app/(app)/train/actions", () => ({ saveEditedSession: h.save, cancelEdit: h.cancel }));

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const lastOp = () => h.ops.at(-1)!;
const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

beforeEach(() => {
  h.ops.length = 0; h.n = 0; vi.clearAllMocks(); localStorage.clear(); vi.useFakeTimers();
  window.scrollTo = () => {};
  Element.prototype.scrollIntoView = () => {};
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("logging sets", () => {
  it("a tick with empty boxes saves last time's numbers", () => {
    render(<SessionView {...workout()} />);
    click(/Set 1 not done/);
    expect(lastOp()).toMatchObject({ a: "set", sessionId: "sess-1", setId: "a-s1", kg: 60, reps: 8, done: true });
  });

  it("saves the numbers you type", () => {
    render(<SessionView {...workout()} />);
    fireEvent.change(screen.getByLabelText("Set 1 weight in kg"), { target: { value: "62,5" } });
    fireEvent.change(screen.getByLabelText("Set 1 reps"), { target: { value: "6" } });
    click(/Set 1 not done/);
    expect(lastOp()).toMatchObject({ kg: 62.5, reps: 6 });
  });

  it("tapping again cycles Hard, Failed, Easy, then clears", () => {
    render(<SessionView {...workout()} />);
    click(/Set 1 not done/);
    for (const effort of ["hard", "failed", "easy", null]) {
      click(/^Set 1 (done|hard|failed|easy)/);
      expect(lastOp()).toMatchObject({ a: "effort", setId: "a-s1", effort });
    }
  });

  it("holding a ticked set unticks it", async () => {
    render(<SessionView {...workout()} />);
    click(/Set 1 not done/);
    // The test browser has no PointerEvent, so mark the press as a real first finger.
    const press = new MouseEvent("pointerdown", { bubbles: true, button: 0 });
    Object.defineProperty(press, "isPrimary", { value: true });
    fireEvent(screen.getByRole("button", { name: /^Set 1 done/ }), press);
    await wait(600);
    expect(lastOp()).toMatchObject({ a: "set", setId: "a-s1", done: false });
  });

  it("moves to the next lift once every set is rated", async () => {
    render(<SessionView {...workout()} />);
    click(/Set 1 not done/); click(/^Set 1 done/);
    click(/Set 2 not done/); click(/^Set 2 done/);
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("Bench Press");
    await wait(2100);
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("Incline Dumbbell Press");
  });

  it("bodyweight lifts log reps only, with no weight box", () => {
    const props = workout();
    props.exercises[0] = { ...props.exercises[0], name: "Triceps Dips" };
    render(<SessionView {...props} />);
    expect(screen.queryByLabelText("Set 1 weight in kg")).toBeNull();
    expect(screen.getAllByText("BW").length).toBeGreaterThan(0);
    fireEvent.change(screen.getByLabelText("Set 1 reps"), { target: { value: "9" } });
    click(/Set 1 not done/);
    expect(lastOp()).toMatchObject({ a: "set", kg: null, reps: 9, done: true });
  });

  it("adds a set", () => {
    render(<SessionView {...workout()} />);
    click("+ Add set");
    expect(lastOp()).toMatchObject({ a: "addSet", seId: "a", setId: "new-1", setNo: 3 });
    expect(screen.getByLabelText("Set 3 reps")).toBeTruthy();
  });

  it("removes the last set", () => {
    render(<SessionView {...workout()} />);
    click(/^Remove set 2/);
    expect(lastOp()).toMatchObject({ a: "delSet", seId: "a", setId: "a-s2" });
    expect(screen.queryByLabelText("Set 2 reps")).toBeNull();
  });
});

describe("changing the workout", () => {
  it("skips a lift with a reason, and undoes it", () => {
    render(<SessionView {...workout()} />);
    click("Skip"); click("Sore");
    expect(lastOp()).toMatchObject({ a: "skip", seId: "a", reason: "sore" });
    click(/Bench Press.*Skipped/);
    expect(lastOp()).toMatchObject({ a: "skip", seId: "a", reason: null });
  });

  it("swaps a lift in place", () => {
    render(<SessionView {...workout()} />);
    click("Swap");
    fireEvent.change(screen.getByPlaceholderText("e.g. KB swings"), { target: { value: "Floor Press" } });
    click("Swap in 1");
    expect(lastOp()).toMatchObject({ a: "lifts", replace: "a", order: ["new-1", "b", "c"], lifts: [{ name: "Floor Press", targetSets: 3, repRange: "8–12" }] });
  });

  it("adds an exercise at the end, using its history for sets and reps", () => {
    render(<SessionView {...workout()} />);
    click(/Add exercise/);
    click(/Seated Row/);
    click("Add 1");
    expect(lastOp()).toMatchObject({ a: "lifts", replace: null, order: ["a", "b", "c", "new-1"], lifts: [{ exerciseId: "ex-row", targetSets: 3, repRange: "10", added: true }] });
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("Seated Row");
  });

  it("opens the add sheet on an empty custom workout", () => {
    render(<SessionView {...workout({ kind: "custom" })} exercises={[]} />);
    expect(screen.getByPlaceholderText("e.g. KB swings")).toBeTruthy();
  });

  it("adds or drops an owed lift", () => {
    const owed = [{ id: "o1", name: "Seated Row", from: "Pull", reason: "sore", date: "2026-12-05", skips30: 1 }] as unknown as Owed[];
    render(<SessionView {...workout()} owed={owed} />);
    click("Add");
    expect(lastOp()).toMatchObject({ a: "lifts", owedId: "o1", lifts: [{ oneOff: true }] });
    cleanup(); h.ops.length = 0;
    render(<SessionView {...workout()} owed={owed} />);
    click("Drop");
    expect(lastOp()).toEqual({ a: "dropOwed", owedId: "o1" });
  });
});

describe("warm-up, ramp-up, cool-down", () => {
  it("ticks warm-up and cool-down, and changes the machine", () => {
    render(<SessionView {...workout()} />);
    click("Warm-up done");
    expect(lastOp()).toMatchObject({ a: "extra", field: "warmup_done", value: true });
    click("Change"); click("Rower");
    expect(lastOp()).toMatchObject({ a: "warmup", warmup: "rower" });
    click(/Cool-down/);
    expect(lastOp()).toMatchObject({ a: "extra", field: "cooldown_done", value: true });
  });

  it("stretches alongside a machine, but not twice", () => {
    render(<SessionView {...workout({ stretch: true })} />);
    click(/^Stretching · 5 min/);
    expect(lastOp()).toMatchObject({ a: "extra", field: "stretch_done", value: true });
    click("Change"); click("Stretching");
    expect(lastOp()).toMatchObject({ a: "warmup", warmup: "stretch" });
    expect(screen.queryByRole("button", { name: /^Stretching · 5 min/ })).toBeNull();
  });

  it("adds stretching mid-workout", () => {
    render(<SessionView {...workout()} />);
    click("Change"); click("Also stretch");
    expect(lastOp()).toMatchObject({ a: "extra", field: "stretch", value: true });
  });

  it("builds ramp-up sets from the lift you pick, and saves nothing", () => {
    render(<SessionView {...workout()} />);
    click("Bench Press");
    for (const i of [1, 2, 3]) click(new RegExp(`Ramp-up ${i},`));
    expect(screen.getByRole("button", { name: /Ramp up.*Done/ })).toBeTruthy();
    expect(h.ops).toEqual([]);
  });

  it("drops the ramp-up and the push to grind on a holiday workout", () => {
    render(<SessionView {...workout({ kind: "kettlebell", holiday: true })} />);
    expect(screen.queryByText("Ramp up")).toBeNull();
    expect(screen.queryByText("Last rep should be a grind")).toBeNull();
    expect(screen.getByText("Slow, controlled reps")).toBeTruthy();
    expect(screen.getByText("Sets done today")).toBeTruthy();
  });

  it("skips the ramp-up for this workout, remembers it, and can undo", () => {
    const { unmount } = render(<SessionView {...workout()} />);
    click("Skip ramp-up");
    expect(screen.getByText("Ramp up skipped")).toBeTruthy();
    expect(h.ops).toEqual([]);
    unmount();
    render(<SessionView {...workout()} />);
    expect(screen.getByText("Ramp up skipped")).toBeTruthy();
    click("Undo");
    expect(screen.getByText("Which lift are you starting with?")).toBeTruthy();
  });
});

describe("finishing", () => {
  it("queues the finish with your check-in, then goes to Train", async () => {
    render(<SessionView {...workout()} />);
    await act(async () => { click("Finish workout"); });
    expect(lastOp()).toMatchObject({ a: "finish", sessionId: "sess-1" });
    expect(h.push).toHaveBeenCalledWith("/train?finished=1");
  });

  it("saving an edit goes to the server only once everything is synced", async () => {
    h.flush.mockResolvedValue(true);
    render(<SessionView {...workout({ editing: true })} />);
    await act(async () => { click("Save changes"); });
    expect(h.save).toHaveBeenCalledWith("sess-1", expect.any(FormData));
    await act(async () => { click("Cancel"); });
    expect(h.cancel).toHaveBeenCalledWith("sess-1");
  });

  it("with no signal, an edit stays on the phone and says so", async () => {
    h.flush.mockResolvedValue(false);
    render(<SessionView {...workout({ editing: true })} />);
    await act(async () => { click("Save changes"); });
    expect(h.save).not.toHaveBeenCalled();
    expect(screen.getByText(/Saving edits needs signal/)).toBeTruthy();
  });
});

describe("discarding from Train", () => {
  const discard = async () => {
    render(<WorkoutOptions sessionId="sess-1" />);
    click("Options");
    click(/^Discard workout/);
    await act(async () => { click("Delete workout"); });
  };

  it("reloads Train once the delete has been sent", async () => {
    h.flush.mockResolvedValue(true);
    await discard();
    expect(lastOp()).toMatchObject({ a: "discard", sessionId: "sess-1" });
    expect(h.refresh).toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("with no signal, says the delete is saved on the phone", async () => {
    h.flush.mockResolvedValue(false);
    await discard();
    expect(screen.getByText(/Deleted on this phone/)).toBeTruthy();
  });
});
