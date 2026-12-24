import { expect, it } from "vitest";
import { abFamily } from "@/lib/finisher";
it("same move, one entry", () => {
  expect(abFamily("Suitcase Carry")).toBe(abFamily("Farmer Carry"));
  expect(abFamily("Weighted cable crunches")).toBe(abFamily("Cable Ab Crunch"));
});
