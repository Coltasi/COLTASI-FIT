/** What you'd weigh at the goal body fat with today's lean mass, to the nearest half kilo. */
export function weightAtGoal(scan: { kg: number; fatPct: number }, goalPct: number): number {
  return Math.round(((scan.kg * (1 - scan.fatPct / 100)) / (1 - goalPct / 100)) * 2) / 2;
}
