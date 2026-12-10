"use client";

import { useEffect, useState } from "react";
import { addDays, todayIn } from "@/lib/dates";
import { isWeighDay } from "@/lib/weigh";
import { reflectEvening } from "@/app/(app)/mind/actions";
import type { LogDue } from "@/app/actions/log-due";
import { kvDel, kvGet, kvKeys, kvSet } from "./idb";
import { enqueue, flushMe, getMeKit, saveMeKit, subscribe } from "./outbox";
import type { MeKit } from "./me-state";

const ME_EVENT = "coltasi:me";
export const REFLECT_EVENT = "coltasi:reflect";
let inflight: Promise<void> | null = null;
let again = false;

/** Fetches a fresh copy when there's signal. Never throws. */
export function refreshMe(): Promise<void> {
  if (inflight) { again = true; return inflight; }
  inflight = (async () => {
    try {
      do {
        again = false;
        if (navigator.onLine === false) return;
        const ctl = new AbortController();
        const t = setTimeout(() => ctl.abort(), 20_000);
        const res = await fetch("/api/offline/me", { credentials: "same-origin", redirect: "manual", signal: ctl.signal }).finally(() => clearTimeout(t));
        if (!res.ok || res.type === "opaqueredirect") return;
        const kit = (await res.json()) as MeKit;
        if (!Array.isArray(kit?.checkins)) return;
        await saveMeKit(kit);
        await attachWakes();
        window.dispatchEvent(new Event(ME_EVENT));
      } while (again);
    } catch {
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}

/** The phone's copy, kept current as things are logged. `undefined` while loading, null if there isn't one. */
export function useMeKit(): MeKit | null | undefined {
  const [kit, setKit] = useState<MeKit | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    const read = () => { getMeKit().then((k) => { if (live) setKit(k ?? null); }).catch(() => { if (live) setKit(null); }); };
    read();
    const off = subscribe(read);
    window.addEventListener(ME_EVENT, read);
    return () => { live = false; off(); window.removeEventListener(ME_EVENT, read); };
  }, []);
  return kit;
}

export const phoneToday = () => todayIn(Intl.DateTimeFormat().resolvedOptions().timeZone);

/** "Due today" worked out on the phone, for when the server can't be asked. */
export async function dueFromPhone(): Promise<LogDue | null> {
  const k = await getMeKit().catch(() => undefined);
  if (!k) return null;
  const today = phoneToday();
  return {
    morning: !k.checkins.some((c) => c.day === today),
    weigh: isWeighDay(today) && !k.weighIns.some((w) => w.day === today) && !k.scanDays.includes(today),
    evening: new Date().getHours() >= 17 && !k.evenings.some((e) => e.day === today),
  };
}

/* ---------------- The Coach's evening reply, which needs signal ---------------- */

const REFLECT = "reflect:";
const running = new Set<string>();

/** Remember that the Coach still has to read this evening. */
export const wantReflect = (day: string) => kvSet(`${REFLECT}${day}`, true).catch(() => {});

/** Asks the Coach to read any evenings still waiting, once everything is synced. One read per evening. */
export async function runReflects(): Promise<void> {
  try {
    const keys = (await kvKeys()).filter((k) => k.startsWith(REFLECT));
    if (!keys.length || navigator.onLine === false || !(await flushMe())) return;
    for (const key of keys) {
      const day = key.slice(REFLECT.length);
      if (running.has(day) || !(await kvGet(key))) continue;
      running.add(day);
      try {
        window.dispatchEvent(new CustomEvent(REFLECT_EVENT, { detail: { day, reading: true, note: null } }));
        await kvDel(key);
        const r = await reflectEvening(day).catch(async () => { await wantReflect(day); return { note: null }; });
        window.dispatchEvent(new CustomEvent(REFLECT_EVENT, { detail: { day, reading: false, note: r.note } }));
      } finally {
        running.delete(day);
      }
    }
  } catch {}
}

/* ---------------- How you woke up, waiting for Garmin's night ---------------- */

const WAKE = "wake:";

/** Hold (or, with null, forget) the wake-up answer for a night the app may not have yet. */
export const holdWake = (night: string, feeling: string | null) =>
  (feeling ? kvSet(`${WAKE}${night}`, feeling) : kvDel(`${WAKE}${night}`)).catch(() => {});

/** Puts held answers on nights that have now arrived. Given up after a week. */
async function attachWakes() {
  const kit = await getMeKit();
  if (!kit) return;
  for (const key of (await kvKeys()).filter((k) => k.startsWith(WAKE))) {
    const night = key.slice(WAKE.length);
    const row = kit.sleep.find((s) => s.night_of === night);
    const feeling = await kvGet<string>(key);
    if (row && !row.wake_feeling && feeling) await enqueue({ a: "wake", night, wake_feeling: feeling });
    if (row || night < addDays(phoneToday(), -7)) await kvDel(key);
  }
}
