"use client";

import { useEffect, useState } from "react";
import { estimateMeal } from "@/app/(app)/food/actions";
import { mealName, outTotals, toItem, type OutSize } from "@/lib/eating-out";
import { numbersProblem } from "@/lib/food-shared";
import { kvDel, kvGet, kvKeys, kvSet } from "./idb";
import { enqueue } from "./outbox";
import { MAX_TRIES } from "./food-photos";

/** Meals eaten out, described with no signal. Each stays on the phone until it has been estimated, then it's logged. */
export type HeldMeal = { id: string; day: string; text: string; place: string | null; size: OutSize; at: string; tries: number; problem: string | null };

const MEALS_EVENT = "coltasi:meals";
const key = (id: string) => `meal:${id}`;
const changed = () => window.dispatchEvent(new Event(MEALS_EVENT));

export async function holdMeal(m: Omit<HeldMeal, "tries" | "problem">): Promise<void> {
  await kvSet(key(m.id), { ...m, tries: 0, problem: null } satisfies HeldMeal);
  changed();
}
export async function removeMeal(id: string): Promise<void> {
  await kvDel(key(id));
  changed();
}
export async function listMeals(): Promise<HeldMeal[]> {
  const keys = (await kvKeys()).filter((k) => k.startsWith("meal:"));
  const all = await Promise.all(keys.map((k) => kvGet<HeldMeal>(k)));
  return all.filter((m): m is HeldMeal => !!m).sort((a, b) => a.at.localeCompare(b.at));
}

/** False when there was no signal, so the rest wait too. */
async function estimateOne(m: HeldMeal): Promise<boolean> {
  let r: Awaited<ReturnType<typeof estimateMeal>>;
  try { r = await estimateMeal(m.text); } catch { return false; }
  // Removed while it was being estimated.
  if (!(await kvGet(key(m.id)))) return true;
  const totals = r && !("error" in r) ? outTotals(r.foods.map(toItem), m.size) : null;
  if (!totals || numbersProblem(totals)) {
    await kvSet(key(m.id), { ...m, tries: m.tries + 1, problem: "Couldn't estimate this meal." });
    changed();
    return true;
  }
  await enqueue({
    a: "food", savedId: null, amount: null, save: null,
    entry: { id: m.id, day: m.day, name: mealName(m.text), ...totals, portion: m.size === "Normal" ? null : `${m.size} meal`, source: "out", place: m.place, at: m.at },
  }, { dropKey: key(m.id) });
  changed();
  return true;
}

let busy = false;
/** Estimates held meals, oldest first, when there's signal. `retry` also retries one that had given up. */
export async function estimateMeals(retry?: string): Promise<void> {
  if (busy || typeof navigator === "undefined" || navigator.onLine === false) return;
  busy = true;
  try {
    const run = async () => {
      for (const m of await listMeals()) {
        if (m.id !== retry && m.tries >= MAX_TRIES) continue;
        if (!(await estimateOne(m))) break;
      }
    };
    const locks = (navigator as Navigator & { locks?: LockManager }).locks;
    if (locks) await locks.request("coltasi-meals", { ifAvailable: true }, async (l) => { if (l) await run(); });
    else await run();
  } catch (e) {
    console.error("Estimating held meals failed", e);
  } finally {
    busy = false;
  }
}

export function useMeals(): HeldMeal[] {
  const [list, setList] = useState<HeldMeal[]>([]);
  useEffect(() => {
    let live = true;
    const read = () => { listMeals().then((l) => { if (live) setList(l); }).catch(() => {}); };
    read();
    window.addEventListener(MEALS_EVENT, read);
    return () => { live = false; window.removeEventListener(MEALS_EVENT, read); };
  }, []);
  return list;
}
