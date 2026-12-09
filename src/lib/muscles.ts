/**
 * Which muscle group each lift trains, how much each group got lately, and what to add when one is light.
 * One primary group per lift (a row counts for back, a press for shoulders or chest), so the weekly
 * numbers are simple and honest rather than double-counted.
 */

export const GROUPS = ["shoulders", "back", "chest", "arms", "legs", "core"] as const;
export type Group = (typeof GROUPS)[number];
export const GROUP_LABEL: Record<Group, string> = { shoulders: "Shoulders", back: "Back", chest: "Chest", arms: "Arms", legs: "Legs", core: "Core" };

type Kind = "iso" | "compound" | "stability";
type Info = { group: Group; target: string; kind: Kind };

/** Exact library names first (lower case), then keyword fallbacks for lifts added later. */
const BY_NAME: Record<string, Info> = {
  "lateral raises": { group: "shoulders", target: "Side delts", kind: "iso" },
  "reverse pec deck": { group: "shoulders", target: "Rear delts", kind: "iso" },
  "kneeling face pulls": { group: "shoulders", target: "Rear delts", kind: "iso" },
  "lying face pulls": { group: "shoulders", target: "Rear delts", kind: "iso" },
  "seated overhead press": { group: "shoulders", target: "Front delts", kind: "compound" },
  "standing overhead press": { group: "shoulders", target: "Front delts", kind: "compound" },
  "zanetti press": { group: "shoulders", target: "Front delts", kind: "compound" },
  "shoulder press + overhead superset": { group: "shoulders", target: "Front delts", kind: "compound" },
  "half-kneeling kettlebell press": { group: "shoulders", target: "Stability", kind: "stability" },
  "kettlebell overhead march": { group: "shoulders", target: "Stability", kind: "stability" },
  "kettlebell halo": { group: "shoulders", target: "Stability", kind: "stability" },
  "kettlebell side lifts": { group: "shoulders", target: "Side delts", kind: "iso" },
  "turkish get-up": { group: "shoulders", target: "Stability", kind: "stability" },
  "kettlebell clean and press": { group: "shoulders", target: "Front delts", kind: "compound" },
  "lat pulldown": { group: "back", target: "Lats", kind: "compound" },
  "australian pull-ups": { group: "back", target: "Upper back", kind: "compound" },
  "negative pull-ups": { group: "back", target: "Lats", kind: "compound" },
  "weighted pull-ups": { group: "back", target: "Lats", kind: "compound" },
  "scapular pull-ups": { group: "back", target: "Upper back", kind: "iso" },
  "chest-supported row": { group: "back", target: "Upper back", kind: "compound" },
  "seated row": { group: "back", target: "Upper back", kind: "compound" },
  "trx rows": { group: "back", target: "Upper back", kind: "compound" },
  "single-arm kettlebell row": { group: "back", target: "Lats", kind: "compound" },
  "deadlift": { group: "back", target: "Lower back", kind: "compound" },
  "bench press": { group: "chest", target: "Chest", kind: "compound" },
  "flat dumbbell press": { group: "chest", target: "Chest", kind: "compound" },
  "incline dumbbell press": { group: "chest", target: "Upper chest", kind: "compound" },
  "single-arm iso db press": { group: "chest", target: "Chest", kind: "compound" },
  "kettlebell floor press": { group: "chest", target: "Chest", kind: "compound" },
  "chest flies": { group: "chest", target: "Chest", kind: "iso" },
  "high to low cable flies": { group: "chest", target: "Lower chest", kind: "iso" },
  "push-ups": { group: "chest", target: "Chest", kind: "compound" },
  "banded push-ups": { group: "chest", target: "Chest", kind: "compound" },
  "triceps dips": { group: "arms", target: "Triceps", kind: "compound" },
  "bar triceps pushdowns": { group: "arms", target: "Triceps", kind: "iso" },
  "overhead rope extensions": { group: "arms", target: "Triceps", kind: "iso" },
  "skull crushers": { group: "arms", target: "Triceps", kind: "iso" },
  "lying face pulls / skull crushers": { group: "arms", target: "Triceps", kind: "iso" },
  "bayesian curl": { group: "arms", target: "Biceps", kind: "iso" },
  "hammer curls": { group: "arms", target: "Biceps", kind: "iso" },
  "hanging bicep curls": { group: "arms", target: "Biceps", kind: "iso" },
  "incline dumbbell curls": { group: "arms", target: "Biceps", kind: "iso" },
  "preacher curls": { group: "arms", target: "Biceps", kind: "iso" },
  "kettlebell curl": { group: "arms", target: "Biceps", kind: "iso" },
  "standing iso dumbbell curls": { group: "arms", target: "Biceps", kind: "iso" },
  "dead hang": { group: "arms", target: "Grip", kind: "stability" },
  "farmer carry": { group: "core", target: "Grip and core", kind: "stability" },
  "suitcase carry": { group: "core", target: "Obliques", kind: "stability" },
  "plank": { group: "core", target: "Core", kind: "stability" },
  "kettlebell dead bug": { group: "core", target: "Core", kind: "stability" },
  "cable oblique extensions": { group: "core", target: "Obliques", kind: "iso" },
  "kneeling woodchopper": { group: "core", target: "Obliques", kind: "iso" },
  "seated linear leg lift": { group: "core", target: "Core", kind: "iso" },
  "round the world": { group: "core", target: "Core", kind: "stability" },
  "bosu round the world": { group: "core", target: "Core", kind: "stability" },
  "crow pose": { group: "core", target: "Core", kind: "stability" },
};

const KEYWORDS: [RegExp, Info][] = [
  [/lateral|side raise/, { group: "shoulders", target: "Side delts", kind: "iso" }],
  [/face pull|rear delt|reverse (pec|fly)/, { group: "shoulders", target: "Rear delts", kind: "iso" }],
  [/overhead press|shoulder press|military|arnold/, { group: "shoulders", target: "Front delts", kind: "compound" }],
  [/pull-?up|chin-?up|pulldown|row/, { group: "back", target: "Upper back", kind: "compound" }],
  [/bench|chest|fly|flies|push-?up/, { group: "chest", target: "Chest", kind: "compound" }],
  [/curl(?!.*ham)/, { group: "arms", target: "Biceps", kind: "iso" }],
  [/tricep|pushdown|extension(?!.*leg)|skull|dip/, { group: "arms", target: "Triceps", kind: "iso" }],
  [/squat|lunge|leg|calf|hamstring|glute|hip|rdl|step-?up|swing|bosu/, { group: "legs", target: "Legs", kind: "compound" }],
  [/plank|dead bug|oblique|ab |abs|core|carry|woodchop/, { group: "core", target: "Core", kind: "stability" }],
];

export function muscleOf(name: string): (Info & { kind: Kind }) | null {
  const n = name.trim().toLowerCase();
  if (BY_NAME[n]) return BY_NAME[n];
  for (const [re, info] of KEYWORDS) if (re.test(n)) return info;
  return null;
}

/** Fewest done sets a week (4-week average) before a group shows as light. Side delts get their own floor. */
const WEEKLY_MIN: Record<Group, number> = { shoulders: 8, back: 10, chest: 8, arms: 8, legs: 10, core: 4 };
const SIDE_DELT_MIN = 4;

/** Which groups a day is for, by its title. Anything else (custom, kettlebell, full body) can take any group. */
export function groupsForDay(title: string): Group[] {
  const t = title.toLowerCase();
  if (/upper/.test(t)) return ["shoulders", "back", "chest", "arms"];
  if (/push/.test(t)) return ["shoulders", "chest", "arms"];
  if (/pull/.test(t)) return ["back", "arms", "shoulders"];
  if (/lower|leg/.test(t)) return ["legs", "core"];
  return [...GROUPS];
}

/** Suggestions per group, best first: each fills a different part of the group. Names match the library. */
const MENU: Record<Group, string[]> = {
  shoulders: ["Lateral Raises", "Reverse Pec Deck", "Half-Kneeling Kettlebell Press", "Kneeling Face Pulls", "Kettlebell Overhead March"],
  back: ["Chest-Supported Row", "Lat Pulldown", "Single-Arm Kettlebell Row", "Scapular Pull-Ups", "TRX Rows"],
  chest: ["Incline Dumbbell Press", "Chest Flies", "High to Low Cable Flies", "Push-Ups"],
  arms: ["Bayesian Curl", "Overhead Rope Extensions", "Hammer Curls", "Bar Triceps Pushdowns"],
  legs: ["Bulgarian Split Squat", "Single-Leg Kettlebell RDL", "Kettlebell Swing", "Goblet Squat", "Hamstring Machine Curl"],
  core: ["Kettlebell Dead Bug", "Suitcase Carry", "Kneeling Woodchopper", "Plank"],
};

const DOSE: Record<Kind, { sets: number; reps: string }> = {
  iso: { sets: 3, reps: "12–15" },
  compound: { sets: 3, reps: "8–10" },
  stability: { sets: 2, reps: "6 a side" },
};

export type GroupStatus = { group: Group; label: string; perWeek: number; light: boolean };
export type Extra = { name: string; group: Group; target: string; sets: number; reps: string; lastKg: number | null;
  /** For ab-finisher moves (no weight logged): the last day it was done. */
  lastDone?: string | null };
export type Nudge = { group: Group; text: string; extra: Extra };

type HistRow = { name: string; date: string; doneSets: number; group?: Group };

/** Done sets a week per group over the last 4 weeks, plus side delts on their own. */
export function balance(rows: HistRow[], today: string): { groups: GroupStatus[]; sideDeltsPerWeek: number } {
  const from = shift(today, -28);
  const sum = new Map<Group, number>();
  let side = 0;
  for (const r of rows) {
    if (r.date < from || r.date > today) continue;
    const m = muscleOf(r.name);
    const g = r.group ?? m?.group;
    if (!g) continue;
    sum.set(g, (sum.get(g) ?? 0) + r.doneSets);
    if (!r.group && m?.target === "Side delts") side += r.doneSets;
  }
  const groups = GROUPS.map((g) => {
    const perWeek = Math.round(((sum.get(g) ?? 0) / 4) * 10) / 10;
    return { group: g, label: GROUP_LABEL[g], perWeek, light: perWeek < WEEKLY_MIN[g] };
  });
  return { groups, sideDeltsPerWeek: Math.round((side / 4) * 10) / 10 };
}

/** Up to 3 extras for a group: not already in today's workout, one per target where possible, lights first. */
export function extrasFor(group: Group, inSession: string[], lastKg: (name: string) => number | null, lightTargets: string[] = [], own: Extra[] = []): Extra[] {
  const have = new Set(inSession.map((n) => n.toLowerCase()));
  // The user's own moves (their ab finisher, for core) come first; the built-in menu fills the rest.
  const mine = own.filter((e) => e.group === group && !have.has(e.name.toLowerCase()));
  const taken = new Set(mine.map((e) => e.name.toLowerCase()));
  const pool: Extra[] = [...mine, ...MENU[group].filter((n) => !have.has(n.toLowerCase()) && !taken.has(n.toLowerCase())).map((name) => {
    const m = muscleOf(name)!;
    return { name, group, target: m.target, ...DOSE[m.kind], lastKg: lastKg(name) };
  })];
  if (mine.length) return pool.slice(0, 3);
  pool.sort((a, b) => Number(lightTargets.includes(b.target)) - Number(lightTargets.includes(a.target)));
  const out: Extra[] = [], seen = new Set<string>();
  for (const e of pool) if (!seen.has(e.target)) { out.push(e); seen.add(e.target); }
  for (const e of pool) if (out.length < 3 && !out.includes(e)) out.push(e);
  return out.slice(0, 3);
}

/**
 * The one Coach nudge for this workout, or null. A focus the user set wins; then side delts when they're
 * very light; then the group furthest under its floor. Only groups that fit today's day are considered.
 */
export function pickNudge(opts: {
  title: string; status: { groups: GroupStatus[]; sideDeltsPerWeek: number }; inSession: string[];
  lastKg: (name: string) => number | null; focus: { group: Group; weeksLeft: number } | null; own?: Extra[];
}): Nudge | null {
  const fits = groupsForDay(opts.title);
  const sets = (x: number) => { const n = Math.round(x); return `${n} ${n === 1 ? "set" : "sets"}`; };
  if (opts.focus && fits.includes(opts.focus.group)) {
    const g = opts.focus.group;
    const extra = extrasFor(g, opts.inSession, opts.lastKg, g === "shoulders" && opts.status.sideDeltsPerWeek < SIDE_DELT_MIN ? ["Side delts"] : [], opts.own)[0];
    if (extra) return { group: g, extra, text: `${GROUP_LABEL[g]} focus, ${opts.focus.weeksLeft} ${opts.focus.weeksLeft === 1 ? "week" : "weeks"} left. Add ${extra.name.toLowerCase()} at the end today?` };
  }
  if (fits.includes("shoulders") && opts.status.sideDeltsPerWeek < SIDE_DELT_MIN) {
    const extra = extrasFor("shoulders", opts.inSession, opts.lastKg, ["Side delts"]).find((e) => e.target === "Side delts");
    if (extra) return { group: "shoulders", extra, text: `Your side delts got ${sets(opts.status.sideDeltsPerWeek)} a week this month. Add ${extra.name.toLowerCase()} at the end today?` };
  }
  const light = opts.status.groups
    .filter((x) => x.light && fits.includes(x.group))
    .sort((a, b) => a.perWeek / WEEKLY_MIN[a.group] - b.perWeek / WEEKLY_MIN[b.group]);
  for (const l of light) {
    const extra = extrasFor(l.group, opts.inSession, opts.lastKg, [], opts.own)[0];
    if (extra) return { group: l.group, extra, text: `Your ${l.label.toLowerCase()} got ${sets(l.perWeek)} a week this month. Add ${extra.name.toLowerCase()} at the end today?` };
  }
  return null;
}

function shift(iso: string, days: number) {
  const d = new Date(iso + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
