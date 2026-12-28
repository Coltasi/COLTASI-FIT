import { describe, expect, it } from "vitest";
import { fmtDate, fmtDay, fmtLong, fmtTick, writeDates } from "@/lib/dates";

describe("dates are written out", () => {
  it("uses the right ending", () => {
    expect(["01", "02", "03", "04", "11", "12", "13", "21", "22", "23", "30", "31"].map((d) => fmtDate(`2027-01-${d}`).slice(8, -6)))
      .toEqual(["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd", "23rd", "30th", "31st"]);
  });
  it("adds the weekday", () => {
    expect(fmtDate("2027-01-07")).toBe("January 7th, 2027");
    expect(fmtDay("2027-01-07")).toBe("Thu, January 7th, 2027");
    expect(fmtLong("2027-01-07")).toBe("Thursday, January 7th, 2027");
    expect(fmtTick("2027-01-07")).toBe("Jan 7th");
  });
  it("rewrites numeric dates in Coach text, and nothing else", () => {
    expect(writeDates("Down 0.3 kg since 12-23-2026 (2026-12-18).")).toBe("Down 0.3 kg since December 23rd, 2026 (December 18th, 2026).");
    expect(writeDates("3 x 8-12 at 60 kg, call 555-12-2026")).toBe("3 x 8-12 at 60 kg, call 555-12-2026");
  });
});
