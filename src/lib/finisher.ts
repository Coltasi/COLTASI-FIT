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

/** One move the Surprise button can pick: how many sets, any reps note, and the last day it was done. */
export type AbPick = { name: string; sets: number; dose: string; lastDone: string | null };

/** Built-in moves that join the user's own when picking a surprise. */
export const AB_POOL: { name: string; dose: string }[] = [
  { name: "Weighted Dead Bugs", dose: "8 per side" },
  { name: "KB Wood Choppers", dose: "10 per side" },
  { name: "Single KB Farmer Carry", dose: "30 m per side" },
  { name: "Cable Ab Crunch", dose: "12–15" },
  { name: "Hanging Leg Raises", dose: "10–12" },
  { name: "Pallof Press", dose: "10 per side" },
  { name: "V Leg Ups", dose: "10–12" },
  { name: "Plank", dose: "45 s" },
];

/** Same move, different wording ("KB Dead Bugs", "Weighted Dead Bugs") → one key. */
export function abFamily(name: string): string {
  const key = name.toLowerCase().replace(/\b(kb|kettlebell|single|weighted|cable|dumbbell|db)\b/g, " ").replace(/s\b/g, "").replace(/\s+/g, " ").trim();
  return SAME_MOVE[key] ?? key;
}
/** Different names for one move. "crunche" is what "crunches" trims to. */
const SAME_MOVE: Record<string, string> = { "suitcase carry": "farmer carry", crunch: "ab crunch", crunche: "ab crunch" };

/**
 * Picks a surprise: never a move already in today's finisher or done last workout; favours what you
 * haven't done for longest (never done counts as longest), with a little randomness among the top few.
 */
export function pickSurprise(pool: AbPick[], exclude: string[], rand = Math.random): AbPick | null {
  const out = new Set(exclude.map(abFamily));
  const options = pool.filter((p) => !out.has(abFamily(p.name)));
  if (!options.length) return null;
  options.sort((a, b) => (a.lastDone ?? "") < (b.lastDone ?? "") ? -1 : (a.lastDone ?? "") > (b.lastDone ?? "") ? 1 : 0);
  const top = options.slice(0, Math.min(3, options.length));
  return top[Math.floor(rand() * top.length)];
}
