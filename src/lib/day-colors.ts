/**
 * One colour per workout, used wherever a workout appears as a tile, so you can spot it at a glance.
 * Split days by name; kettlebell, custom and holiday by kind.
 */
const BY_NAME: Record<string, string> = {
  upper: "#2387a6",  // Kingfisher blue
  lower: "#27836b",  // Jade
  push: "#d0612f",   // Ember
  pull: "#5b5f97",   // Indigo
  legs: "#9a4a7a",   // Plum
};
export function dayColor(name: string | null | undefined, kind?: string | null): string {
  if (kind === "kettlebell") return "#b44824";
  if (kind === "custom") return "#17315a";
  if (kind === "holiday") return "#8a6d1f";
  const n = (name ?? "").toLowerCase();
  for (const k of Object.keys(BY_NAME)) if (n.startsWith(k)) return BY_NAME[k];
  if (/kettlebell/.test(n)) return "#b44824";
  if (/holiday/.test(n)) return "#8a6d1f";
  return "#17315a";
}
/** A light background of the same colour. */
export const tint = (c: string, pct = 14) => `color-mix(in srgb, ${c} ${pct}%, white)`;
