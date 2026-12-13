import { describe, expect, it } from "vitest";
import { painAreasFrom } from "@/lib/check-in";

describe("painAreasFrom", () => {
  it("reads areas from typed text", () => {
    expect(painAreasFrom("Lower back and left knee")).toEqual(["lower_back", "knee"]);
    expect(painAreasFrom("upper back, between shoulder blades")).toEqual(["upper_back"]);
    expect(painAreasFrom("back of my knee")).toEqual(["knee"]);
  });
  it("handles nothing, unknown and sick-only", () => {
    expect(painAreasFrom("none")).toEqual([]);
    expect(painAreasFrom("big toe")).toEqual(["other"]);
    expect(painAreasFrom("sinus flare", true)).toEqual([]);
  });
});
