"use client";

import { useEffect, useSyncExternalStore } from "react";
import { getServerState, getState, load, subscribe } from "./outbox";

function subscribeOnline(cb: () => void) {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => { window.removeEventListener("online", cb); window.removeEventListener("offline", cb); };
}

/** The offline outbox's state for the UI: what's waiting, whether it's sending, and whether the phone has signal. */
export function useSync() {
  useEffect(() => { void load(); }, []);
  const state = useSyncExternalStore(subscribe, getState, getServerState);
  const online = useSyncExternalStore(subscribeOnline, () => navigator.onLine !== false, () => true);
  return { ...state, online };
}
