import type { SEx } from "@/app/(app)/train/session/[id]/session-view";
import type { Candidate, LastTime } from "@/lib/data";
import type { Owed, SkipReason } from "@/lib/owed";
import type { AbMove, AbPick } from "@/lib/finisher";
import type { More } from "@/app/(app)/train/session/[id]/more";
import type { Units } from "@/lib/units";
import type { SetEffort } from "@/lib/set-effort";
import type { Label } from "@/lib/portion";
import type { DrinkKind } from "@/lib/drinks";

export type LiveSession = {
  id: string; kind: string; title: string;
  warmup: string | null; warmup_min: number; warmup_done: boolean; cooldown: boolean; cooldown_done: boolean;
  finisher: boolean; finisher_done: boolean;
  finisher_moves?: AbMove[];
  editing?: boolean;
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
      warmup: string | null; warmupMin: number; finisher: string | null; finisherMoves: AbMove[] | null; cooldown: boolean; lifts: NewLift[] }
  | { a: "set"; sessionId: string; setId: string; kg: number | null; reps: number | null; done: boolean; at: string }
  | { a: "effort"; sessionId: string; setId: string; effort: SetEffort | null }
  | { a: "addSet"; sessionId: string; seId: string; setId: string; setNo: number }
  | { a: "skip"; sessionId: string; seId: string; reason: SkipReason | null }
  | { a: "extra"; sessionId: string; field: "warmup_done" | "finisher_done" | "cooldown_done"; value: boolean }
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
  | FoodOp;

/** One food-log row as the phone made it. `id` is made on the phone so a retry can't add it twice. */
export type FoodEntry = {
  id: string; day: string; name: string; kcal: number; protein_g: number; carbs_g: number | null; fat_g: number | null;
  portion: string | null; source: "manual" | "saved" | "barcode" | "photo" | "text" | "drink"; at: string;
};
export type FoodEdit = { id: string; name: string; kcal: number; protein_g: number; carbs_g: number | null; fat_g: number | null; day: string; remove?: boolean; portion?: string | null };

export type FoodOp =
  /** `savedId`: logged from this saved food. `save`: create or refresh a saved food with this label. */
  | { a: "food"; entry: FoodEntry; savedId: string | null; amount: number | null; save: { id: string; label: Label; amount: number } | null }
  | { a: "foodDrink"; id: string; day: string; kind: DrinkKind; count: number; at: string }
  | { a: "foodEdit"; edits: FoodEdit[] }
  | { a: "savedDelete"; savedId: string };

export const isFoodOp = (op: Op): op is FoodOp => op.a === "food" || op.a === "foodDrink" || op.a === "foodEdit" || op.a === "savedDelete";

export type QueuedOp = { opId: string; op: Op; createdAt: number; seq?: number };

export const opSession = (op: Op): string | null => ("sessionId" in op ? op.sessionId : null);

/** Ops that change one set, keyed by set id: those sets show the "waiting to sync" badge. */
export function opSetId(op: Op): string | null {
  if (op.a === "set" || op.a === "effort" || op.a === "addSet") return op.setId;
  return null;
}
