/**
 * Which muscle regions each lift works, for the muscle map. Tags are keyed by exercises.name and
 * name a primary list and a secondary list. Regions follow the map artwork (see muscle-art.ts), so
 * heads that can be seen on the surface (triceps, biceps, delts, quads) are separate.
 */
export const REGION_NAMES = {
  fdelt: "Front delt", sdelt: "Side delt", rdelt: "Rear delt",
  uchest: "Upper chest", lchest: "Lower chest",
  bi_long: "Biceps, long head", bi_short: "Biceps, short head", brach: "Brachialis",
  tri_long: "Triceps, long head", tri_lat: "Triceps, lateral head", tri_med: "Triceps, medial head",
  forearm_f: "Forearm flexors", forearm_e: "Forearm extensors",
  uabs: "Upper abs", labs: "Lower abs", obl: "Obliques", serratus: "Serratus", hipflex: "Hip flexors",
  rf: "Quads, rectus femoris", vl: "Quads, outer", vm: "Quads, inner",
  adductors: "Inner thigh", tib: "Shins",
  traps_u: "Upper traps", traps_m: "Mid traps", traps_l: "Lower traps",
  lats_u: "Lats, upper", lats_m: "Lats, mid", lats_l: "Lats, lower",
  erectors: "Lower back, erectors", ql: "Lower back, QL",
  glute_max: "Glute max", glute_med: "Glute med",
  ham_med: "Hamstrings, inner", ham_lat: "Hamstrings, outer",
  gas_med: "Calf, inner head", gas_lat: "Calf, outer head", soleus: "Soleus",
} as const;

export type Region = keyof typeof REGION_NAMES;

/** Deep muscles that sit under others: counted and listed, but they have no surface area to draw. */
export const DEEP_NAMES = { brach: "Brachialis", tri_med: "Triceps, medial head" } as const;
export type DeepRegion = keyof typeof DEEP_NAMES;
export type Tagged = Region | DeepRegion;

export const nameOf = (k: string): string => (REGION_NAMES as Record<string, string>)[k] ?? (DEEP_NAMES as Record<string, string>)[k] ?? k;
export const isDeep = (k: string): k is DeepRegion => k in DEEP_NAMES;

/** Regions that can be drawn: every named region except the deep ones. */
export const DRAWN = (Object.keys(REGION_NAMES) as Tagged[]).filter((k) => !isDeep(k));

type Tag = { p: Tagged[]; s: Tagged[] };
const t = (p: string, s = ""): Tag => ({ p: p.split(" ").filter(Boolean) as Tagged[], s: s.split(" ").filter(Boolean) as Tagged[] });

const FRONT_SQUAT = t("vl vm rf glute_max", "erectors adductors uabs");
const PRESS = t("fdelt sdelt tri_lat tri_med", "uchest traps_u tri_long serratus");
const CURL = t("bi_short bi_long", "brach forearm_f");
const PUSHUP = t("lchest uchest tri_lat", "fdelt tri_med serratus uabs");
const CALF = t("gas_med gas_lat", "soleus");
const HIP_THRUST = t("glute_max", "ham_med ham_lat glute_med adductors");

export const TAGS: Record<string, Tag> = {
  "Bench Press": t("lchest uchest tri_lat tri_med", "fdelt tri_long serratus"),
  "Chest-Supported Row": t("lats_u lats_m traps_m", "rdelt bi_long bi_short traps_l"),
  "Standing Overhead Press": PRESS,
  "Seated Overhead Press": PRESS,
  "Lat Pulldown": t("lats_m lats_l", "lats_u bi_short brach forearm_f"),
  "High to Low Cable Flies": t("lchest", "fdelt"),
  "Lying Face Pulls / Skull Crushers": t("rdelt tri_long", "traps_m tri_lat tri_med"),
  "Front Squat": FRONT_SQUAT,
  "Kettlebell Front Squat": FRONT_SQUAT,
  "Clean Front Squat": t("vl vm rf glute_max", "erectors traps_u uabs fdelt"),
  "Deadlift": t("glute_max ham_med ham_lat erectors", "lats_m traps_u traps_m forearm_f ql glute_med vl vm"),
  "Barbell Hip Thrust": HIP_THRUST,
  "Hip Thrust Machine": HIP_THRUST,
  "Single Leg Weighted Calf Raise": CALF,
  "Leg Press Calf Raise": CALF,
  "Smith Machine Calf Raises": CALF,
  "Seated Weighted Calf Raise": t("soleus", "gas_med gas_lat"),
  "RDL": t("ham_med ham_lat glute_max", "erectors forearm_f glute_med ql"),
  "Single-Leg Kettlebell RDL": t("ham_med ham_lat glute_max", "erectors glute_med uabs"),
  "45-Degree Hip Hinge": t("glute_max ham_med ham_lat", "erectors"),
  "Incline Dumbbell Press": t("uchest fdelt", "lchest tri_lat tri_med"),
  "Flat Dumbbell Press": t("lchest uchest tri_lat", "fdelt tri_med tri_long"),
  "Lateral Raises": t("sdelt", "traps_u fdelt"),
  "Banded Push-Ups": PUSHUP,
  "Push-Ups": PUSHUP,
  "Overhead Rope Extensions": t("tri_long tri_med", "tri_lat"),
  "Bar Triceps Pushdowns": t("tri_lat tri_med", "tri_long"),
  "Skull Crushers": t("tri_long tri_med", "tri_lat"),
  "Triceps Dips": t("lchest tri_lat tri_med tri_long", "fdelt uchest"),
  "Weighted Pull-Ups": t("lats_u lats_m lats_l", "bi_long bi_short brach traps_l forearm_f rdelt"),
  "Seated Row": t("lats_u lats_m traps_m", "rdelt bi_short brach traps_l erectors"),
  "Reverse Pec Deck": t("rdelt", "traps_m lats_u"),
  "Kneeling Face Pulls": t("rdelt traps_m", "traps_l sdelt"),
  "Incline Dumbbell Curls": t("bi_long", "bi_short brach forearm_f"),
  "Hammer Curls": t("brach forearm_f", "bi_long bi_short"),
  "Scapular Pull-Ups": t("traps_l lats_l", "lats_m forearm_f"),
  "Kettlebell Curl": CURL,
  "Hanging Bicep Curls": CURL,
  "Standing Iso Dumbbell Curls": CURL,
  "Back Squat": t("vl vm rf glute_max", "adductors erectors glute_med"),
  "Bulgarian Split Squat": t("vl vm glute_max", "rf glute_med adductors ham_med ham_lat"),
  "Single-Leg Lunge": t("vl vm glute_max", "rf ham_med ham_lat glute_med adductors"),
  "Single-Leg Press": t("vl vm rf glute_max", "adductors"),
  "Glute Ham Raise": t("ham_med ham_lat", "glute_max gas_med gas_lat erectors"),
  "Hamstring Machine Curl": t("ham_med ham_lat", "gas_med gas_lat"),
  "Goblet Squat": t("vl vm rf glute_max", "uabs adductors"),
  "Bosu Ski Jumps": t("vl vm glute_max gas_med gas_lat", "glute_med uabs"),
  "Bosu Single Leg Squat": t("vl vm glute_max", "glute_med ham_med ham_lat uabs"),
  "Kettlebell Swing": t("glute_max ham_med ham_lat", "erectors uabs fdelt forearm_f traps_u"),
  "Farmer Carry": t("forearm_f forearm_e traps_u", "uabs obl glute_med gas_med gas_lat"),
  "Suitcase Carry": t("obl forearm_f", "traps_u glute_med erectors"),
  "Single-Arm Kettlebell Row": t("lats_u lats_m traps_m", "rdelt bi_short brach obl"),
  "Turkish Get-Up": t("fdelt obl uabs", "glute_max tri_lat serratus hipflex glute_med"),
  "Kettlebell Clean and Press": t("fdelt sdelt glute_max", "traps_u tri_lat uabs ham_med ham_lat forearm_f"),
  "Kettlebell Floor Press": t("lchest uchest tri_lat", "fdelt tri_med"),
  "Half-Kneeling Kettlebell Press": t("fdelt sdelt", "tri_lat tri_med obl glute_med uabs"),
  "Single-Arm Iso DB Press": t("lchest uchest", "tri_lat fdelt obl"),
  "Zanetti Press": t("fdelt sdelt tri_lat", "traps_u tri_med uchest uabs"),
  "Chest Flies": t("uchest lchest", "fdelt"),
  "Plank": t("uabs labs", "fdelt serratus glute_max"),
  "Kettlebell Halo": t("fdelt sdelt", "traps_u uabs rdelt"),
  "Kettlebell High Pull": t("rdelt sdelt traps_m traps_u", "glute_max ham_med ham_lat bi_short brach forearm_f"),
  "Kettlebell Pullover": t("lats_u lats_m lchest", "tri_long serratus uabs"),
  "Round the World": t("fdelt sdelt", "uabs traps_u"),
  "Kettlebell Overhead March": t("fdelt uabs obl", "hipflex traps_u"),
  "Kettlebell Dead Bug": t("uabs labs", "hipflex obl"),
  "Kneeling Woodchopper": t("obl uabs", "fdelt serratus"),
  "Crow Pose": t("uabs fdelt", "tri_lat forearm_f hipflex"),
  // Lifts in the real program that are not in the guide library.
  "Barbell Strict Press": t("fdelt sdelt", "tri_lat tri_med traps_u uchest uabs"),
  "Bayesian Curl": t("bi_long bi_short", "brach forearm_f"),
  "Smith Machine Front Squat": t("vl vm rf", "glute_max adductors erectors uabs"),
  "Seated Hamstring Curl": t("ham_med ham_lat", "gas_med gas_lat"),
  "Dead Hang": t("forearm_f lats_u", "lats_m serratus forearm_e"),
  "Negative Pull-Ups": t("lats_u lats_m", "bi_long bi_short brach forearm_f traps_l rdelt"),
  "Australian Pull-Ups": t("lats_m traps_m rdelt", "bi_short bi_long brach traps_l lats_u forearm_f"),
  "Cable Oblique Extensions": t("obl", "uabs"),
  // Ab finisher moves (src/lib/finisher.ts). They are not in the lift library, so they are tagged by name here.
  "KB Wood Choppers": t("obl uabs", "fdelt serratus"),
  "Single KB Farmer Carry": t("obl forearm_f", "traps_u glute_med ql erectors"),
  "KB Dead Bugs": t("uabs labs", "hipflex obl"),
  "Weighted Dead Bugs": t("uabs labs", "hipflex obl"),
  "Cable Ab Crunch": t("uabs labs", "serratus"),
  "Hanging Leg Raises": t("labs hipflex", "uabs forearm_f"),
  "Pallof Press": t("obl uabs", "serratus fdelt"),
  "V Leg Ups": t("uabs labs", "hipflex"),
};

/** Finisher moves as map input: each move's own sets, 3 when it has none. */
export const finisherLifts = (moves: { name: string; sets?: number }[]): LiftSets[] =>
  moves.map((m) => ({ name: m.name, sets: m.sets ?? 3 }));

/**
 * Fallback for any exercise without an explicit tag: reads the name. First matching rule wins.
 * Explicit TAGS always take priority, so a wrong guess is fixed by adding a line there.
 */
const RULES: [RegExp, Tag][] = [
  [/leg curl|hamstring curl|nordic/, t("ham_med ham_lat", "gas_med gas_lat")],
  [/hip thrust|glute bridge|bridge|kickback|abduct/, t("glute_max", "glute_med ham_med ham_lat")],
  [/deadlift|rdl|good ?morning|hyperext|back extension/, t("glute_max ham_med ham_lat erectors", "adductors ql forearm_f traps_m")],
  [/calf|calves/, t("gas_med gas_lat soleus")],
  [/leg extension/, t("vl vm rf")],
  [/squat|leg press|lunge|step.?up|hack/, t("vl vm rf glute_max", "adductors erectors ham_med ham_lat")],
  [/adductor/, t("adductors")],
  [/hammer curl|reverse curl|zottman/, t("brach forearm_f forearm_e", "bi_long bi_short")],
  [/preacher|spider|concentration/, t("bi_short bi_long", "brach forearm_f")],
  [/curl/, t("bi_long bi_short", "brach forearm_f")],
  [/skull|pushdown|push-down|kickback|tricep|triceps|overhead extension|jm press|close.?grip/, t("tri_long tri_lat tri_med", "uchest")],
  [/dip/, t("lchest tri_lat tri_med", "fdelt")],
  [/lateral raise|side raise|upright row/, t("sdelt", "traps_u fdelt")],
  [/rear delt|reverse fly|face pull|band pull.?apart/, t("rdelt traps_m", "traps_l sdelt")],
  [/front raise|halo/, t("fdelt", "sdelt uchest traps_u")],
  [/shrug/, t("traps_u", "traps_m forearm_f")],
  [/incline.*(press|fly)/, t("uchest fdelt", "lchest tri_lat tri_med")],
  [/decline.*press/, t("lchest", "tri_lat tri_med fdelt")],
  [/shoulder press|overhead press|military|strict press|arnold|push press|landmine press/, t("fdelt sdelt", "tri_lat tri_med traps_u uchest uabs")],
  [/bench|chest press|push.?up|floor press|fly|flye|pec/, t("lchest uchest", "fdelt tri_lat tri_med")],
  [/pull.?up|chin.?up|pulldown|pull-down|lat /, t("lats_u lats_m lats_l", "bi_long bi_short brach rdelt traps_l forearm_f")],
  [/row/, t("lats_m traps_m rdelt", "bi_long bi_short brach lats_u traps_l erectors forearm_f")],
  [/pullover/, t("lats_u lats_m", "uchest tri_long")],
  [/hang|grip|farmer|carry/, t("forearm_f forearm_e", "traps_u lats_u")],
  [/oblique|wood ?chop|russian twist|side bend|pallof/, t("obl", "uabs serratus")],
  [/crunch|sit.?up|plank|dead bug|leg raise|knee raise|ab wheel|rollout|hollow|v.?up|toe touch|\bab\b|\babs\b/, t("uabs labs", "serratus hipflex")],
  [/swing|clean|snatch/, t("glute_max ham_med ham_lat", "erectors fdelt traps_u forearm_f uabs")],
];

/** Explicit tag if there is one, else a guess from the name, else null. */
export function tagFor(name: string): Tag | null {
  if (TAGS[name]) return TAGS[name];
  const n = name.toLowerCase();
  for (const [re, tag] of RULES) if (re.test(n)) return tag;
  return null;
}

/** Secondary work counts as half a set. */
export const SECONDARY_WEIGHT = 0.5;

export type LiftSets = { name: string; sets: number };
export type Tally = { score: Partial<Record<Tagged, number>>; unmapped: string[] };

/** Effective sets per region: a primary set counts 1, a secondary set counts half. */
export function tally(lifts: LiftSets[]): Tally {
  const score: Partial<Record<Tagged, number>> = {};
  const unmapped: string[] = [];
  for (const l of lifts) {
    const tag = tagFor(l.name);
    if (!tag) { if (!unmapped.includes(l.name)) unmapped.push(l.name); continue; }
    for (const r of tag.p) score[r] = (score[r] ?? 0) + l.sets;
    for (const r of tag.s) score[r] = (score[r] ?? 0) + l.sets * SECONDARY_WEIGHT;
  }
  return { score, unmapped };
}

/** Shade 0 (lightest) to 3 (darkest) for one region, relative to the busiest region in the session. */
export function shadeOf(value: number, max: number): 0 | 1 | 2 | 3 {
  const r = max > 0 ? value / max : 0;
  return r > 0.75 ? 3 : r > 0.5 ? 2 : r > 0.25 ? 1 : 0;
}

/** Regions the app never flags as missed or low (forearm extensors, lower abs, obliques, hip flexors, shins). They still shade if a lift works them. */
export const NOT_TRACKED: Region[] = ["forearm_e", "labs", "obl", "hipflex", "tib"];
export const isTracked = (k: string) => !(NOT_TRACKED as string[]).includes(k);

export const AREAS = ["Chest", "Shoulders", "Back", "Arms", "Core", "Legs"] as const;
export type Area = (typeof AREAS)[number];
export const AREA_OF: Record<Tagged, Area> = {
  uchest: "Chest", lchest: "Chest",
  fdelt: "Shoulders", sdelt: "Shoulders", rdelt: "Shoulders",
  traps_u: "Back", traps_m: "Back", traps_l: "Back", lats_u: "Back", lats_m: "Back", lats_l: "Back", erectors: "Back", ql: "Back",
  bi_long: "Arms", bi_short: "Arms", brach: "Arms", tri_long: "Arms", tri_lat: "Arms", tri_med: "Arms", forearm_f: "Arms", forearm_e: "Arms",
  uabs: "Core", labs: "Core", obl: "Core", serratus: "Core", hipflex: "Core",
  rf: "Legs", vl: "Legs", vm: "Legs", adductors: "Legs", tib: "Legs", glute_max: "Legs", glute_med: "Legs",
  ham_med: "Legs", ham_lat: "Legs", gas_med: "Legs", gas_lat: "Legs", soleus: "Legs",
};

/** Tracked, drawable regions with no work, for the "Not hit" list. */
export function missed(score: Tally["score"]): Region[] {
  return DRAWN.filter((k) => isTracked(k) && !score[k]) as Region[];
}
