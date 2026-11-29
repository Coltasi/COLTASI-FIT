/**
 * Your ab finisher moves. Do at least one per workout. Each move has a number of sets you can change
 * in the workout; your list (the default row in the `finishers` table) remembers it for next time.
 */
export type AbMove = { name: string; dose: string; sets?: number; done?: boolean };
export const DEFAULT_AB_MOVES: AbMove[] = [
  { name: "KB Wood Choppers", dose: "10 per side", sets: 3 },
  { name: "Single KB Farmer Carry", dose: "30 m per side", sets: 3 },
  { name: "KB Dead Bugs", dose: "8 per side", sets: 3 },
];
export const AB_FINISHER_NAME = "Ab finisher";
export const clampSets = (n: unknown) => Math.min(10, Math.max(1, Math.round(Number(n) || 3)));
