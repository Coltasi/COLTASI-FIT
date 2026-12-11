import { describe, expect, it } from "vitest";
import { isAbMove, isLift, mergedInto } from "@/lib/library";
import { GROUPS, LIFT_GROUPS, extrasFor, groupsForDay, pickNudge } from "@/lib/muscles";

describe("ab moves stay out of the lift list", () => {
  it("never suggests an ab move or retired exercise as a lift", () => {
    for (const g of GROUPS) for (const e of extrasFor(g, [], () => null)) expect(isLift(e.name), e.name).toBe(true);
  });

  it("has no core suggestion on any day, even with a core focus switched on", () => {
    expect(LIFT_GROUPS).not.toContain("core");
    for (const title of ["Upper", "Lower", "Push", "Pull", "Legs", "Custom workout"]) {
      expect(groupsForDay(title)).not.toContain("core");
      const nudge = pickNudge({
        title, inSession: [], lastKg: () => null, focus: { group: "core", weeksLeft: 4 },
        status: { sideDeltsPerWeek: 10, groups: [{ group: "core", label: "Core", perWeek: 0, light: true }] },
      });
      expect(nudge).toBeNull();
    }
  });

  it("recognises other spellings", () => {
    for (const n of ["Round the Worlds", "KB overhead march", "wood chopper", "planks"]) expect(isAbMove(n), n).toBe(true);
    for (const n of ["Turkish Get-Up", "Smith Machine Front Squat", "Back Squat Smith Machine", "Deadlift", "Kettlebell Front Squat"]) expect(isLift(n), n).toBe(true);
    expect(mergedInto("barbell hip thrust")).toBe("Hip Thrust Machine");
    expect(mergedInto("Kettlebell Front Squat")).toBeNull();
  });
});
