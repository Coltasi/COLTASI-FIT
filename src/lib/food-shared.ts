/** Food rules used by both the phone (before queueing) and the server (when it syncs). */
export const clampKcal = (n: number) => Math.max(0, Math.min(5000, Math.round(Number(n) || 0)));
export const clampP = (n: number) => Math.max(0, Math.min(500, Math.round((Number(n) || 0) * 10) / 10));
/** Carbs/fat: empty or unusable means "not known", kept apart from 0. */
export const optG = (n: number | null | undefined) => (n == null || !Number.isFinite(Number(n)) ? null : clampP(Number(n)));
export const okG = (n: number | null | undefined) => (n != null && Number.isFinite(n) && n > 0 && n <= 5000 ? Math.round(n * 10) / 10 : null);
export const okAmount = (n: number) => (Number.isFinite(n) && n > 0 && n <= 5000 ? Math.round(n * 100) / 100 : null);

type Numbers = { kcal: number; protein_g: number; carbs_g: number | null; fat_g: number | null; fiber_g?: number | null };

/** Why these numbers can't be saved, or null when they're fine. `who` prefixes the message. */
export function numbersProblem(m: Numbers, who = ""): string | null {
  const cap = (s: string) => (who ? `${who}: ${s}` : s[0].toUpperCase() + s.slice(1));
  if (!Number.isFinite(m.kcal) || m.kcal < 0 || m.kcal > 5000) return cap("calories should be between 0 and 5,000.");
  for (const [label, v] of [["protein", m.protein_g], ["carbs", m.carbs_g], ["fat", m.fat_g], ["fiber", m.fiber_g]] as const) {
    if (v != null && (!Number.isFinite(v) || v < 0 || v > 500)) return cap(`${label} should be between 0 and 500 g.`);
  }
  return null;
}

/** Fiber for the day: the usual 14 g per 1,000 kcal (35 g at 2,500). A floor, like protein. */
export const fiberTarget = (kcal: number | null | undefined) => (kcal ? Math.round((kcal * 14) / 1000) : null);
