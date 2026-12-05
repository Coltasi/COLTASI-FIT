/**
 * Workout tile colour. One brand colour (navy) for every workout: the per-day rainbow was too much.
 * Kept as a function so callers don't change; terracotta is reserved for "next" and actions.
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function dayColor(_name?: string | null, _kind?: string | null): string {
  return "#17315a";
}
/** A light background of the same colour. */
export const tint = (c: string, pct = 8) => `color-mix(in srgb, ${c} ${pct}%, var(--surface))`;
