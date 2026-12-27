/**
 * Tanita history for Ask Coach. Changes are worked out here so the model never does the math.
 * Pure functions, no database access.
 */
type Num = number | string | null;

export type ScanRow = {
  scanned_on: string;
  weight_kg: Num;
  body_fat_pct: Num;
  fat_mass_kg: Num;
  muscle_mass_kg: Num;
  water_pct: Num;
};

const KEYS = ["weight_kg", "body_fat_pct", "fat_mass_kg", "muscle_mass_kg", "muscle_pct_of_weight", "water_pct"] as const;
type Values = Record<(typeof KEYS)[number], number | null>;

const r1 = (n: number) => Math.round(n * 10) / 10;
const num = (v: Num) => (v == null ? null : Number(v));

function values(r: ScanRow): Values {
  const weight = num(r.weight_kg), muscle = num(r.muscle_mass_kg);
  return {
    weight_kg: weight,
    body_fat_pct: num(r.body_fat_pct),
    fat_mass_kg: num(r.fat_mass_kg),
    muscle_mass_kg: muscle,
    muscle_pct_of_weight: weight && muscle != null ? r1((muscle / weight) * 100) : null,
    water_pct: num(r.water_pct),
  };
}

/** `rows` newest first. Each change compares only scans that both have that number. */
export function scanHistory(rows: ScanRow[]) {
  if (!rows.length) return null;
  const scans = rows.map((r) => ({ date: r.scanned_on, ...values(r) }));
  const change = (pick: (older: typeof scans) => (typeof scans)[number] | undefined) =>
    Object.fromEntries(KEYS.flatMap((k) => {
      const has = scans.filter((s) => s[k] != null);
      const from = pick(has.slice(1));
      return from ? [[k, { change: r1(has[0][k]! - from[k]!), from: from.date, to: has[0].date }]] : [];
    }));
  return { scans, sincePreviousScan: change((o) => o[0]), sinceFirstScan: change((o) => o.at(-1)) };
}
