"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { enqueue, flushMe } from "./outbox";
import type { Op } from "./types";

/**
 * Saves on the phone, then sends. With signal you land on the usual screen; without it, `live` (the same screen
 * drawn from the phone). A screen that is already drawn from the phone passes `onDone` instead.
 */
export function useSave(onDone?: (support: boolean) => void) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async (op: Op, to: string, live: string, support = false) => {
    setPending(true);
    setError(null);
    try {
      await enqueue(op);
    } catch {
      setPending(false);
      setError("This phone couldn't store that. Try again.");
      return;
    }
    if (onDone) { onDone(support); return; }
    // A full load on purpose with no signal: the app can't navigate without the server.
    if (!(await flushMe())) { window.location.assign(live); return; }
    router.push(to);
    router.refresh();
  };
  return { save, pending, error, setError };
}
