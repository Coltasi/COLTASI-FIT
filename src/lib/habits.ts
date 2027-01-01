import type { Habit } from "@/app/(app)/mind/habits/habits-section";

/** Habits you answer yourself. The daily line has nothing to answer, and breathwork comes in from the watch. */
export const askable = (h: Pick<Habit, "line" | "source">) => !h.line && h.source !== "breathwork";

/** How many habits still want a yes or no for that day. They're answered once, in the evening check-in. */
export const habitsLeft = (habits: Habit[], day: string) => habits.filter((h) => askable(h) && !(day in h.done)).length;
