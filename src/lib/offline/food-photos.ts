"use client";

import { useEffect, useState } from "react";
import { estimateFood } from "@/app/(app)/food/actions";
import { scale } from "@/lib/portion";
import { numbersProblem } from "@/lib/food-shared";
import { kvDel, kvGet, kvKeys, kvSet } from "./idb";
import { enqueue } from "./outbox";

/**
 * Photos taken with no signal. Each stays on the phone, with the grams, until it has been read;
 * the reading then goes into the normal outbox. A photo is only removed once its entry is saved
 * there, or when you remove it yourself.
 */
export type HeldPhoto = { id: string; day: string; grams: number; name: string; photo: string; at: string; tries: number; problem: string | null };

export const PHOTOS_EVENT = "coltasi:photos";
/** After this many unsuccessful reads, stop trying by itself (each read costs money). */
export const MAX_TRIES = 2;
const key = (id: string) => `photo:${id}`;
const changed = () => window.dispatchEvent(new Event(PHOTOS_EVENT));

export async function holdPhoto(p: Omit<HeldPhoto, "tries" | "problem">): Promise<void> {
  await kvSet(key(p.id), { ...p, tries: 0, problem: null } satisfies HeldPhoto);
  changed();
}
export async function removePhoto(id: string): Promise<void> {
  await kvDel(key(id));
  changed();
}
export async function listPhotos(): Promise<HeldPhoto[]> {
  const keys = (await kvKeys()).filter((k) => k.startsWith("photo:"));
  const all = await Promise.all(keys.map((k) => kvGet<HeldPhoto>(k)));
  return all.filter((p): p is HeldPhoto => !!p).sort((a, b) => a.at.localeCompare(b.at));
}

async function readOne(p: HeldPhoto): Promise<boolean> {
  let r: Awaited<ReturnType<typeof estimateFood>>;
  try {
    r = await estimateFood({ photo: p.photo, text: p.name || null });
  } catch {
    return false; // No signal: keep it, and don't count it as a try.
  }
  // Removed while it was being read.
  if (!(await kvGet(key(p.id)))) return true;
  const fail = async (problem: string) => { await kvSet(key(p.id), { ...p, tries: p.tries + 1, problem }); changed(); return true; };
  if (!r || "error" in r) return fail("Couldn't read this photo.");
  const m = scale({ kcal: r.kcal, protein_g: r.protein_g, carbs_g: r.carbs_g, fat_g: r.fat_g, fiber_g: r.fiber_g, baseG: 100, packG: null }, p.grams);
  if (numbersProblem(m)) return fail("The numbers came out too big. Check the grams.");
  const name = (p.name || r.name).slice(0, 80);
  await enqueue({
    a: "food", savedId: null, amount: p.grams, save: null,
    entry: { id: p.id, day: p.day, name, ...m, portion: `${Math.round(p.grams)} g`, source: "photo", at: p.at },
  }, { dropKey: key(p.id) });
  changed();
  return true;
}

let reading = false;
/** Reads held photos, oldest first, when there's signal. `retry` also retries one that had given up. */
export async function readPhotos(retry?: string): Promise<void> {
  if (reading || typeof navigator === "undefined" || navigator.onLine === false) return;
  reading = true;
  try {
    const run = async () => {
      for (const p of await listPhotos()) {
        if (p.id !== retry && p.tries >= MAX_TRIES) continue;
        if (!(await readOne(p))) break;
      }
    };
    const locks = (navigator as Navigator & { locks?: LockManager }).locks;
    if (locks) await locks.request("coltasi-photos", { ifAvailable: true }, async (l) => { if (l) await run(); });
    else await run();
  } catch (e) {
    console.error("Reading held photos failed", e);
  } finally {
    reading = false;
  }
}

export function usePhotos(): HeldPhoto[] {
  const [list, setList] = useState<HeldPhoto[]>([]);
  useEffect(() => {
    let live = true;
    const read = () => { listPhotos().then((l) => { if (live) setList(l); }).catch(() => {}); };
    read();
    window.addEventListener(PHOTOS_EVENT, read);
    return () => { live = false; window.removeEventListener(PHOTOS_EVENT, read); };
  }, []);
  return list;
}
