/**
 * The one place that says what belongs in the lift list.
 * - Ab moves live only in the ab finisher, never among the lifts.
 * - Retired exercises are no longer offered or planned. Their logged history stays.
 * - Merged names point at the exercise that replaced them.
 */
import { exerciseKey } from "@/lib/exercise-match";

const keys = (names: string[]) => new Set(names.map(exerciseKey));

const AB = keys([
  "Bosu Round the World", "Cable Ab Crunch", "Cable Oblique Extensions", "Cable Side Pulls", "Farmer Carry",
  "Single KB Farmer Carry", "Hanging Leg Raises", "Pallof Press", "Plank", "Round the World", "Seated Linear Leg Lift",
  "Suitcase Carry", "V Leg Ups", "Weighted Dead Bugs", "KB Dead Bugs", "Wood Choppers", "KB Wood Choppers",
  "Kneeling Woodchopper", "Kettlebell Overhead March", "KB Russian Twists",
]);

const RETIRED = keys([
  "Back Squat", "Clean Front Squat", "Dumbbell Step-Up", "Kettlebell Reverse Lunge", "Banded Push-Ups",
  "Kettlebell Floor Press", "Half-Kneeling Kettlebell Press", "Lying Face Pulls", "Standing Overhead Press",
  "Hammer Curls", "Kettlebell Curl", "Glute Ham Raise", "Single-Leg Press", "Smith Machine Calf Raises",
  "Standing Iso Dumbbell Curls", "Weighted Pull-Ups", "Crow Pose", "Single-Arm Iso DB Press",
  "Shoulder Press + Overhead Superset", "Lying Face Pulls / Skull Crushers",
]);

const MERGED = new Map(([
  ["Front Squat", "Smith Machine Front Squat"],
  ["Front Squat Barbell", "Smith Machine Front Squat"],
  ["Hamstring Machine Curl", "Seated Hamstring Curl"],
  ["Incline Dumbbell Curls", "Hanging Bicep Curls"],
  ["Barbell Hip Thrust", "Hip Thrust Machine"],
] as const).map(([from, to]) => [exerciseKey(from), to as string]));

export const isAbMove = (name: string) => AB.has(exerciseKey(name));
export const isRetired = (name: string) => RETIRED.has(exerciseKey(name));
/** Can this be planned or offered as a lift? */
export const isLift = (name: string) => !isAbMove(name) && !isRetired(name);
/** The exercise a merged name now belongs to, or null. */
export const mergedInto = (name: string) => MERGED.get(exerciseKey(name)) ?? null;
