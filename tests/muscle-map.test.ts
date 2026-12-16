import { describe, expect, it } from "vitest";
import { GUIDES } from "@/lib/exercise-guides";
import { ART } from "@/lib/muscle-art";
import { AB_POOL, DEFAULT_AB_MOVES } from "@/lib/finisher";
import { AREA_OF, DRAWN, DEEP_NAMES, NOT_TRACKED, REGION_NAMES, tagFor, finisherLifts, TAGS, missed, shadeOf, tally } from "@/lib/muscle-map";

describe("muscle map tags", () => {
  it("tags every lift in the exercise library", () => {
    const untagged = Object.keys(GUIDES).filter((n) => !TAGS[n]);
    expect(untagged).toEqual([]);
  });

  it("only uses known regions, with at least one primary per lift", () => {
    const known = new Set<string>([...Object.keys(REGION_NAMES), ...Object.keys(DEEP_NAMES)]);
    for (const [name, t] of Object.entries(TAGS)) {
      expect(t.p.length, name).toBeGreaterThan(0);
      for (const r of [...t.p, ...t.s]) expect(known.has(r), `${name}: ${r}`).toBe(true);
      expect(t.s.filter((r) => t.p.includes(r)), `${name} lists a region as both`).toEqual([]);
    }
  });

  it("has artwork for every drawn region, front or back", () => {
    const drawn = new Set(ART.map((a) => a.key));
    const nowhere = DRAWN.filter((r) => !drawn.has(r));
    expect(nowhere).toEqual([]);
  });
});

describe("tally", () => {
  it("counts a primary set as 1 and a secondary set as half", () => {
    const { score } = tally([{ name: "Bench Press", sets: 4 }]);
    expect(score.lchest).toBe(4);
    expect(score.fdelt).toBe(2);
  });

  it("adds across lifts and reports lifts it has no tags for", () => {
    const { score, unmapped } = tally([{ name: "Bench Press", sets: 3 }, { name: "Flat Dumbbell Press", sets: 3 }, { name: "My Made Up Lift", sets: 2 }]);
    expect(score.lchest).toBe(6);
    expect(unmapped).toEqual(["My Made Up Lift"]);
  });

  it("lists drawn regions with no work as missed", () => {
    const { score } = tally([{ name: "Lateral Raises", sets: 4 }]);
    const m = missed(score);
    expect(m).not.toContain("sdelt");
    expect(m).toContain("rdelt");
  });

  it("never flags the untracked regions as missed", () => {
    const m = missed(tally([]).score);
    for (const r of NOT_TRACKED) expect(m).not.toContain(r);
    expect(m).toContain("uabs");
  });

  it("tags the program lifts that are not in the guide library", () => {
    for (const n of ["Barbell Strict Press", "Bayesian Curl", "Smith Machine Front Squat", "Seated Hamstring Curl", "Dead Hang", "Negative Pull-Ups", "Australian Pull-Ups", "Cable Oblique Extensions"]) expect(TAGS[n], n).toBeDefined();
  });

  it("guesses muscles from the name for lifts with no explicit tag", () => {
    expect(tagFor("Hypothetical Cable Curl")?.p).toContain("bi_long");
    expect(tagFor("Machine Hack Squat")?.p).toContain("vl");
    expect(tagFor("Chest Supported T-Bar Row")?.p).toContain("lats_m");
    expect(tagFor("Standing Calf Raise")?.p).toContain("soleus");
    expect(tagFor("Totally Unknown Move")).toBeNull();
    expect(tagFor("Dead Hang")).toBe(TAGS["Dead Hang"]);
  });

  it("tags every ab finisher move", () => {
    for (const m of [...DEFAULT_AB_MOVES, ...AB_POOL]) expect(TAGS[m.name], m.name).toBeDefined();
  });

  it("counts the default finisher toward core", () => {
    const sc = tally(finisherLifts(DEFAULT_AB_MOVES)).score;
    expect(sc.uabs).toBe(6);
  });

  it("puts every region in an area", () => {
    for (const k of [...Object.keys(REGION_NAMES), ...Object.keys(DEEP_NAMES)]) expect(AREA_OF[k as keyof typeof AREA_OF], k).toBeDefined();
  });

  it("shades relative to the busiest region", () => {
    expect(shadeOf(10, 10)).toBe(3);
    expect(shadeOf(5, 10)).toBe(1);
    expect(shadeOf(1, 10)).toBe(0);
  });
});
