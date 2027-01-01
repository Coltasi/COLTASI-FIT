import type { Ingredient } from "@/lib/dish";
import type { SEx } from "@/app/(app)/train/session/[id]/lift";
import type { Candidate, LastTime } from "@/lib/data";
import type { Owed, SkipReason } from "@/lib/owed";
import type { AbMove, AbPick } from "@/lib/finisher";
import type { More } from "@/app/(app)/train/session/[id]/more";
import type { Units } from "@/lib/units";
import type { SetEffort } from "@/lib/set-effort";
import type { Label } from "@/lib/portion";
import type { DrinkKind } from "@/lib/drinks";
import type { EveningKey } from "@/lib/mind";

export type LiveSession = {
  id: string; kind: string; title: string;
  warmup: string | null; warmup_min: number; warmup_done: boolean; stretch: boolean; stretch_done: boolean; cooldown: boolean; cooldown_done: boolean;
  finisher: boolean; finisher_done: boolean;
  finisher_moves?: AbMove[];
  editing?: boolean;
  /** A kettlebell workout on a break: showing up is what counts. */
  holiday?: boolean;
};

/** Everything the workout screen draws from. Saved on the phone so the screen opens with no signal. */
export type LiveProps = {
  session: LiveSession;
  exercises: SEx[];
  candidates: Candidate[];
  owed: Owed[];
  initialOpen: string | null;
  units: Units;
  more?: More;
  abPool?: AbPick[];
  abSkip?: string[];
  checkIn?: { feel: string | null; pains: string[]; notes: string | null; effort?: string | null };
};

/** A saved workout on the phone. `finished` once Finish was tapped (the finish may still be waiting to sync). */
export type Snapshot = { props: LiveProps; finished?: boolean; savedAt: number };

/** One lift being added to a workout, with the ids the phone made for it and its sets. */
export type NewLift = {
  seId: string;
  /** Known when it came from the plan or the lift list. Otherwise the server finds or creates it by name. */
  exerciseId: string | null;
  name: string;
  targetSets: number;
  repRange: string | null;
  /** Plan lifts only: the original exercise this one stands in for. */
  subFor?: string | null;
  added?: boolean;
  oneOff?: boolean;
  setIds: string[];
  /** Phone only (the server ignores it): last time's numbers, so the new lift shows them straight away. */
  last?: LastTime | null;
};

/** Every change the workout screen can make. Each is saved on the phone first, then sent in order. */
export type Op =
  | { a: "start"; sessionId: string; dayId: string | null; kind: "split" | "kettlebell" | "custom"; title: string; date: string | null;
      warmup: string | null; warmupMin: number; finisher: string | null; finisherMoves: AbMove[] | null; stretch: boolean; cooldown: boolean; lifts: NewLift[] }
  | { a: "set"; sessionId: string; setId: string; kg: number | null; reps: number | null; done: boolean; at: string }
  | { a: "effort"; sessionId: string; setId: string; effort: SetEffort | null }
  | { a: "addSet"; sessionId: string; seId: string; setId: string; setNo: number }
  | { a: "delSet"; sessionId: string; seId: string; setId: string }
  | { a: "skip"; sessionId: string; seId: string; reason: SkipReason | null }
  | { a: "extra"; sessionId: string; field: "warmup_done" | "stretch" | "stretch_done" | "finisher_done" | "cooldown_done"; value: boolean }
  | { a: "warmup"; sessionId: string; warmup: string }
  | { a: "warmupMin"; sessionId: string; min: number }
  /** The full lift order after a drag. */
  | { a: "order"; sessionId: string; order: string[] }
  /** Lifts added (Add exercise, Want more, owed) or swapped in for `replace`, then the full order. */
  | { a: "lifts"; sessionId: string; lifts: NewLift[]; replace: string | null; owedId: string | null; order: string[] }
  | { a: "finisher"; sessionId: string; finisher: { name: string; moves: AbMove[] } | null }
  | { a: "finisherMove"; name: string }
  | { a: "dropOwed"; owedId: string }
  | { a: "extraNote"; sessionId: string; note: string }
  | { a: "focus"; group: string | null }
  | { a: "finish"; sessionId: string; feel: string | null; pains: string[]; notes: string | null; effort: string | null; at: string }
  | { a: "discard"; sessionId: string }
  | { a: "restart"; sessionId: string }
  | { a: "skipDay"; dayId: string | null; dayName: string | null; reason: string; note: string; date: string | null }
  | { a: "undoSkipDay"; date: string | null }
  | FoodOp
  | MeOp;

/** One food-log row as the phone made it. `id` is made on the phone so a retry can't add it twice. */
export type FoodEntry = {
  id: string; day: string; name: string; kcal: number; protein_g: number; carbs_g: number | null; fat_g: number | null; fiber_g?: number | null;
  portion: string | null; source: "manual" | "saved" | "barcode" | "photo" | "text" | "drink" | "out"; at: string;
  /** Where a meal eaten out was (source "out"). */
  place?: string | null;
};
export type FoodEdit = { id: string; name: string; kcal: number; protein_g: number; carbs_g: number | null; fat_g: number | null; fiber_g?: number | null; day: string; remove?: boolean; portion?: string | null };

export type FoodOp =
  /** `savedId`: logged from this saved food. `save`: create or refresh a saved food with this label. */
  | { a: "food"; entry: FoodEntry; savedId: string | null; amount: number | null; save: { id: string; label: Label; amount: number; recipe?: Ingredient[] } | null }
  | { a: "foodDrink"; id: string; day: string; kind: DrinkKind; count: number; at: string }
  | { a: "foodEdit"; edits: FoodEdit[] }
  | { a: "savedDelete"; savedId: string }
  /** Saves a food without logging it: a new one added while building a dish. */
  | { a: "savedPut"; id: string; name: string; label: Label; amount: number; at: string };

export const isFoodOp = (op: Op): op is FoodOp => op.a === "food" || op.a === "foodDrink" || op.a === "foodEdit" || op.a === "savedDelete" || op.a === "savedPut";

export type QueuedOp = { opId: string; op: Op; createdAt: number; seq?: number };

export const opSession = (op: Op): string | null => ("sessionId" in op ? op.sessionId : null);

/** Ops that change one set, keyed by set id: those sets show the "waiting to sync" badge. */
export function opSetId(op: Op): string | null {
  if (op.a === "set" || op.a === "effort" || op.a === "addSet" || op.a === "delSet") return op.setId;
  return null;
}

/** Check-ins, Mind, sleep, weigh-ins and steps. Every op carries the day it was made on, so a late sync lands on the right day. */
export type MindValues = {
  mood: number; energy: number; anxiety: number; depression: number; appetite: number; sex_drive: number | null;
  breathwork: boolean; journaling: boolean;
};
export type SleepValues = { night: string; hours: number; wake_feeling: string | null; flags: string[] };
export type StackValues = { id: string; name: string; kind: "medication" | "supplement"; dose: number | null; unit: string | null; timing: string | null };

export type MeOp =
  /** `sleep` is always null now (older app versions could queue hours); `wake` is how you woke up, saved onto Garmin's night. */
  | { a: "morning"; day: string; mind: MindValues & { sick: boolean; pain_areas: string[]; body_note: string | null }; sleep: SleepValues | null; wake: { night: string; wake_feeling: string | null } | null }
  /** A wake-up answer held on the phone until Garmin's night appeared. */
  | { a: "wake"; night: string; wake_feeling: string }
  | { a: "mindCheckin"; day: string; mind: MindValues & { side_effects: string[]; notes: string | null } }
  | { a: "tick"; itemId: string; day: string; on: boolean }
  | { a: "stackItem"; item: StackValues; isNew: boolean; day: string }
  | { a: "stackStop"; itemId: string; restart: boolean; day: string }
  | { a: "evening"; day: string; field: EveningKey; value: number | null }
  | { a: "eveningNote"; day: string; field: EveningKey; note: string }
  | { a: "sleep"; sleep: SleepValues & { note: string | null } }
  | { a: "weigh"; day: string; kg: number }
  | { a: "steps"; day: string; steps: number }
  | { a: "stepsDelete"; day: string };

const ME = ["morning", "wake", "mindCheckin", "tick", "stackItem", "stackStop", "evening", "eveningNote", "sleep", "weigh", "steps", "stepsDelete"];
export const isMeOp = (op: Op): op is MeOp => ME.includes(op.a);
