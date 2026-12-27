import { describe, expect, it } from "vitest";
import { scanHistory, type ScanRow } from "../src/lib/scan-history";

const row = (scanned_on: string, weight: number, muscle: number | null): ScanRow =>
  ({ scanned_on, weight_kg: String(weight), body_fat_pct: 20, fat_mass_kg: 20, muscle_mass_kg: muscle, water_pct: null });

describe("scanHistory", () => {
  it("is null with no scans", () => expect(scanHistory([])).toBeNull());

  it("works out changes, skipping scans that lack a number", () => {
    const h = scanHistory([row("2026-03-01", 98, null), row("2026-02-01", 100, 75), row("2026-01-01", 104, 74)])!;
    expect(h.sincePreviousScan.weight_kg).toEqual({ change: -2, from: "2026-02-01", to: "2026-03-01" });
    expect(h.sinceFirstScan.weight_kg?.change).toBe(-6);
    expect(h.sincePreviousScan.muscle_mass_kg).toEqual({ change: 1, from: "2026-01-01", to: "2026-02-01" });
    expect(h.sincePreviousScan.water_pct).toBeUndefined();
    expect(h.scans[1].muscle_pct_of_weight).toBe(75);
  });
});
