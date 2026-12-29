/** Kettlebell lists: typed as "8, 12, 16", stored as sorted kg. */
export const DEFAULT_TRAVEL_BELLS = [8, 12];

/** Reads a typed list of weights. Drops anything that isn't a sensible kg value, sorts it and removes repeats. */
export function parseBells(text: string): number[] {
  return [...new Set(text.split(/[,\s]+/).map(Number).filter((kg) => kg > 0 && kg <= 100))].sort((a, b) => a - b);
}

/** "20 kg", or "8, 12 and 20 kg". */
export function bellsLabel(bells: number[]): string {
  return `${bells.length > 1 ? `${bells.slice(0, -1).join(", ")} and ` : ""}${bells.at(-1)} kg`;
}

/** The bell to pick up when you'd want this weight: the heaviest one that isn't above it, or the lightest you have. */
export function nearestBell(kg: number, bells: number[]): number {
  return Math.max(...bells.filter((b) => b <= kg), Math.min(...bells));
}
