/**
 * Total steps over a chart range, compact so it fits a stat tile on a phone: "67,359", "539k", "3.1M".
 */
export function stepTotalLine(total: number): string {
  if (total >= 1_000_000) return `${(Math.round(total / 100_000) / 10).toFixed(1)}M`;
  if (total >= 100_000) return `${Math.round(total / 1000)}k`;
  return Math.round(total).toLocaleString("en-US");
}
