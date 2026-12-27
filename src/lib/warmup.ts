/** Warm-up lengths you can pick, in minutes. The database allows the same range (5 to 30, steps of 5). */
export const WARMUP_MINS = [5, 10, 15, 20, 25, 30];
export const DEFAULT_WARMUP_MIN = 10;

/** Every warm-up you can pick. The database checks the same values (sessions_warmup_check), so a new one needs a migration. */
export const WARMUPS = [
  { v: "stairs", l: "Stairs" },
  { v: "elliptical", l: "Elliptical" },
  { v: "treadmill", l: "Treadmill" },
  { v: "rower", l: "Rower" },
  { v: "stretch", l: "Stretching" },
];
export const isWarmup = (v: string) => WARMUPS.some((w) => w.v === v);
export const warmupLabel = (v: string) => WARMUPS.find((w) => w.v === v)?.l ?? v;

/** Stretching done as well as a machine has a fixed length. As the warm-up itself, it uses the length you pick. */
export const STRETCH_MIN = 5;

/** What a workout starts with: a machine and a stretch at the gym, just a stretch on holiday (no machines there). */
export const defaultWarmup = (program: string) =>
  program === "holiday" ? { warmup: "stretch", stretch: false } : { warmup: "treadmill", stretch: true };
