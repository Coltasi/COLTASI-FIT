import { describe, expect, it } from "vitest";
import { liftSignal } from "@/lib/coach-signals";
import { topKg } from "@/lib/load";
import { beat } from "@/app/(app)/train/session/[id]/lift";

const perf = (date: string, kg: number, reps: number) => ({ date, sets: [{ weight_kg: kg, reps }] });

describe("assisted lifts: less help is harder", () => {
  it("takes the least help as the top set", () => {
    expect(topKg([35, 30, 27.5], true)).toBe(27.5);
    expect(topKg([35, 30, 27.5], false)).toBe(35);
  });
  it("counts dropping help as progress", () => {
    const s = liftSignal({ name: "Negative Pull-Ups", modality: "bodyweight", repRange: "5–10", history: [perf("2026-12-01", 35, 8), perf("2026-12-08", 30, 8)] }, [], false)!;
    expect(s.top).toBe(30);
    expect(s.change?.kg).toBe(5);
    expect(s.line).toContain("less help");
  });
  it("suggests taking help away once the range is hit twice", () => {
    const s = liftSignal({ name: "Negative Pull-Ups", modality: "bodyweight", repRange: "5–8", history: [perf("2026-12-01", 30, 8), perf("2026-12-08", 30, 8)] }, [], false)!;
    expect(s.call).toBe("up");
    expect(s.nextKg).toBe(27.5);
  });
  it("flags a set with less help as beating last time", () => {
    expect(beat(27.5, 5, { weight_kg: 30, reps: 8 }, "metric", true)).toContain("less help");
    expect(beat(35, 8, { weight_kg: 30, reps: 8 }, "metric", true)).toBeNull();
  });
});
