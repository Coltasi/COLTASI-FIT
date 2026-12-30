import { beforeEach, describe, expect, it, vi } from "vitest";
import { isShared, readTab, rememberTab } from "@/lib/came-from";
import { targetFits, type OnTrack } from "@/lib/on-track";

describe("pages that open from more than one tab", () => {
  beforeEach(() => {
    const m = new Map<string, string>();
    vi.stubGlobal("sessionStorage", { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) });
  });
  it("go back to the tab you came from", () => {
    expect(readTab()).toBeNull();
    rememberTab("/progress");
    for (const p of ["/mind", "/mind/history", "/checkin", "/train/session/1", "/steps"]) rememberTab(p);
    expect(readTab()).toBe("/progress");
    rememberTab("/");
    expect(readTab()).toBe("/");
    expect(["/mind", "/steps", "/coach", "/train/history"].every(isShared)).toBe(true);
    expect(isShared("/score")).toBe(false);
  });
});

describe("a new calorie target", () => {
  const t = (state: string, good: boolean | null, tooFast = false) => ({ verdict: { state, good }, tooFast }) as unknown as OnTrack;
  it("is never offered against the Coach", () => {
    expect(targetFits(t("yes", true), 2300, 2500)).toBe(false);
    expect(targetFits(t("flat", false), 2300, 2500)).toBe(true);
    expect(targetFits(t("muscle", false), 2300, 2500)).toBe(false);
    expect(targetFits(t("slow", false, true), 2700, 2500)).toBe(true);
    expect(targetFits(null, 2300, 2500)).toBe(true);
  });
});
