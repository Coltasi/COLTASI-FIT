/**
 * Total steps over a chart range: "Total 67,359 steps", "Total 3.1M steps".
 * The range itself is the highlighted pill right above, so the line stays short enough for one line on a 320 px phone.
 */
export function stepTotalLine(total: number): string {
  const n = total >= 1_000_000 ? `${(Math.round(total / 100_000) / 10).toFixed(1)}M` : Math.round(total).toLocaleString("en-US");
  return `Total ${n} steps`;
}
