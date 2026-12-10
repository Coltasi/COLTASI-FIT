"use client";

import { useEffect, useState } from "react";
import { getFoodKit, saveFoodKit, subscribe } from "./outbox";
import { PHOTOS_EVENT } from "./food-photos";
import type { FoodKit } from "./food-state";

export const FOOD_EVENT = "coltasi:food";
let inflight: Promise<void> | null = null;
let again = false;

/** Fetches a fresh food copy when there's signal. Never throws. */
export function refreshFood(): Promise<void> {
  if (inflight) { again = true; return inflight; }
  inflight = (async () => {
    try {
      do {
        again = false;
        if (navigator.onLine === false) return;
        const ctl = new AbortController();
        const t = setTimeout(() => ctl.abort(), 20_000);
        const res = await fetch("/api/offline/food", { credentials: "same-origin", redirect: "manual", signal: ctl.signal }).finally(() => clearTimeout(t));
        if (!res.ok || res.type === "opaqueredirect") return;
        const kit = (await res.json()) as FoodKit;
        if (!Array.isArray(kit?.saved)) return;
        await saveFoodKit(kit);
        window.dispatchEvent(new Event(FOOD_EVENT));
      } while (again);
    } catch {
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}

/** The phone's food copy, kept current as things are logged. `undefined` while loading, null if there isn't one. */
export function useFoodKit(): FoodKit | null | undefined {
  const [kit, setKit] = useState<FoodKit | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    const read = () => { getFoodKit().then((k) => { if (live) setKit(k ?? null); }).catch(() => { if (live) setKit(null); }); };
    read();
    const off = subscribe(read);
    window.addEventListener(FOOD_EVENT, read);
    window.addEventListener(PHOTOS_EVENT, read);
    return () => { live = false; off(); window.removeEventListener(FOOD_EVENT, read); window.removeEventListener(PHOTOS_EVENT, read); };
  }, []);
  return kit;
}
