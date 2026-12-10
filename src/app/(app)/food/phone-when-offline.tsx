"use client";

import { useEffect, useRef } from "react";
import { useSync } from "@/lib/offline/use-sync";
import { refreshFood } from "@/lib/offline/food";
import { isFoodOp } from "@/lib/offline/types";

/**
 * On the server's food screens. A saved copy of them can be out of date, so with no signal (or with
 * food still waiting to sync) it switches to the screen drawn from the phone, once, on opening.
 * With signal, it keeps the phone's food copy fresh.
 */
export function PhoneWhenOffline({ to }: { to: string }) {
  const sync = useSync();
  const decided = useRef(false);
  useEffect(() => { void refreshFood(); }, []);
  useEffect(() => {
    if (decided.current || !sync.ready) return;
    const stuck = (sync.phase === "waiting" || sync.phase === "failed") && sync.items.some((q) => isFoodOp(q.op));
    if (navigator.onLine === false || stuck) window.location.replace(to);
    decided.current = true;
  }, [sync.ready, sync.phase, sync.items, to]);
  return null;
}
