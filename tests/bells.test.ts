import { describe, expect, it } from "vitest";
import { liftTag } from "@/components/coach-plan";
import { bellsLabel, nearestBell, parseBells } from "@/lib/bells";
import { liftSignal, type LiftSignal } from "@/lib/coach-signals";

const up = (top: number, nextKg: number) => ({ name: "Bulgarian Split Squat", call: "up", bodyweight: false, top, nextKg }) as LiftSignal;

describe("bell lists", () => {
  it("reads a typed list", () => expect(parseBells("20, 8 12,8 x -4")).toEqual([8, 12, 20]));
  it("labels one or many", () => {
    expect(bellsLabel([20])).toBe("20 kg");
    expect(bellsLabel([8, 12, 20])).toBe("8, 12 and 20 kg");
  });
  it("picks the closest bell you can manage", () => {
    expect(nearestBell(44, [12, 20])).toBe(20);
    expect(nearestBell(16, [12, 20])).toBe(12);
    expect(nearestBell(16, [20])).toBe(20);
  });
});

describe("Coach tag on a break", () => {
  it("swaps a gym weight for the bell you have", () => expect(liftTag(up(44, 46), 44, [20], "metric")).toEqual({ tone: "down", text: "Use 20 kg", kg: 20 }));
  it("says so with no Coach call too", () => expect(liftTag(null, 16, [20], "metric")).toEqual({ tone: "up", text: "Use 20 kg", kg: 20 }));
  it("stays quiet when you're already on that bell", () => expect(liftTag(up(20, 24), 20, [20], "metric")).toBeNull());
  it("keeps a call you can follow", () => expect(liftTag(up(16, 20), 16, [16, 20], "metric")?.text).toBe("↑ 20 kg"));
  it("leaves bodyweight lifts and gym days alone", () => {
    expect(liftTag(null, null, [20], "metric")).toBeNull();
    expect(liftTag(up(44, 46), 44, null, "metric")).toMatchObject({ kg: 46 });
  });
  it("never says to drop to the bell you're already on", () => {
    const history = [10, 10, 10, 10].map((reps, i) => ({ date: `2026-12-0${i + 1}`, sets: [{ weight_kg: 20, reps, effort: "hard" as const }] }));
    expect(liftSignal({ name: "Goblet Squat", modality: "kettlebell", repRange: "12", history }, [20], false)).toMatchObject({ call: "hold", nextKg: null });
  });
});
