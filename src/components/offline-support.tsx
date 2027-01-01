"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useSync } from "@/lib/offline/use-sync";
import { refreshKit } from "@/lib/offline/kit";
import { isFoodOp, isMeOp, opSetId } from "@/lib/offline/types";
import { refreshFood } from "@/lib/offline/food";
import { readPhotos } from "@/lib/offline/food-photos";
import { estimateMeals } from "@/lib/offline/food-meals";
import { refreshMe, runReflects } from "@/lib/offline/me";

const SYNCED_SHOW_MS = 3000;

/**
 * Mounted inside the signed-in app shell.
 * - Asks the service worker to cache the main screens (and the JS/CSS they need) so the app opens
 *   offline. The worker throttles this itself.
 * - Keeps this phone's start kit fresh, so a workout can start with no signal.
 * - Shows the sync banner: no signal, syncing, all synced, or couldn't sync yet.
 * - Refreshes the current screen with live data when the connection returns.
 */
export function OfflineSupport() {
  const router = useRouter();
  const sync = useSync();
  const [now, setNow] = useState(() => Date.now());
  const sentFood = useRef(false);
  const hasFood = sync.items.some((q) => isFoodOp(q.op));
  useEffect(() => { if (hasFood) sentFood.current = true; }, [hasFood]);
  const sentMe = useRef(false);
  const hasMe = sync.items.some((q) => isMeOp(q.op) || q.op.a === "skipDay" || q.op.a === "undoSkipDay");
  useEffect(() => { if (hasMe) sentMe.current = true; }, [hasMe]);

  useEffect(() => {
    const warm = () => {
      if (!navigator.onLine) return;
      if ("serviceWorker" in navigator) {
        navigator.serviceWorker.ready.then((reg) => reg.active?.postMessage({ type: "warm" })).catch(() => {});
      }
      void refreshKit();
      void refreshFood();
      void refreshMe();
      void runReflects();
      void readPhotos();
      void estimateMeals();
    };
    const goOnline = () => { router.refresh(); warm(); };
    const synced = () => {
      void refreshKit();
      void refreshFood();
      void refreshMe();
      void runReflects();
      // Same for the screens behind check-ins, Mind, sleep, steps and weigh-ins.
      if (sentMe.current) {
        sentMe.current = false;
        if (/^\/($|mind|steps|progress|train)/.test(window.location.pathname) && !window.location.pathname.startsWith("/train/session")) router.refresh();
      }
      // A Food screen that was up while its entries sent should now show them.
      if (sentFood.current) {
        sentFood.current = false;
        if (/^\/food(?!\/live)/.test(window.location.pathname)) router.refresh();
      }
    };
    const visible = () => { if (document.visibilityState === "visible") { void readPhotos(); void estimateMeals(); } };
    document.addEventListener("visibilitychange", visible);
    const retry = window.setInterval(() => { void readPhotos(); void estimateMeals(); }, 60_000);
    // Let the current screen finish loading before warming the others.
    const t = window.setTimeout(warm, 3000);
    window.addEventListener("online", goOnline);
    window.addEventListener("coltasi:synced", synced);
    return () => {
      window.clearTimeout(t);
      window.clearInterval(retry);
      document.removeEventListener("visibilitychange", visible);
      window.removeEventListener("online", goOnline);
      window.removeEventListener("coltasi:synced", synced);
    };
  }, [router]);

  // "All synced" shows for a few seconds, then goes.
  useEffect(() => {
    if (!sync.syncedAt) return;
    const t = window.setTimeout(() => setNow(Date.now()), SYNCED_SHOW_MS + 50);
    return () => window.clearTimeout(t);
  }, [sync.syncedAt]);

  const n = sync.items.length;
  const sets = new Set(sync.items.map((q) => opSetId(q.op)).filter(Boolean)).size;
  const onlySets = n > 0 && sync.items.every((q) => opSetId(q.op));
  const what = onlySets ? `${sets} ${sets === 1 ? "set" : "sets"}` : `${n} ${n === 1 ? "change" : "changes"}`;

  let banner: { tone: "blue" | "green" | "ember"; icon: ReactNode; text: string } | null = null;
  if (n && sync.phase === "failed") banner = { tone: "ember", icon: <IconAlert />, text: sync.error?.startsWith("Sign in") ? sync.error : `Couldn't sync yet. Your changes are safe. ${sync.error?.startsWith("Another workout") ? sync.error : "Trying again."}` };
  else if (n && (!sync.online || sync.phase === "waiting")) banner = { tone: "blue", icon: <IconCloudOff />, text: `No signal. ${what[0].toUpperCase()}${what.slice(1)} saved on your phone.` };
  else if (n) banner = { tone: "blue", icon: <IconSync />, text: `Syncing ${what}…` };
  else if (!sync.online) banner = { tone: "blue", icon: <IconCloudOff />, text: "No signal. What you log still saves on your phone." };
  else if (sync.syncedAt && now - sync.syncedAt < SYNCED_SHOW_MS) banner = { tone: "green", icon: <IconCheckSmall />, text: "All synced" };
  if (!banner) return null;

  const look = banner.tone === "green"
    ? { background: "var(--tint-jade)", color: "var(--good-text)" }
    : banner.tone === "ember"
      ? { background: "var(--tint-ember)", color: "var(--ember-text)" }
      : { background: "var(--tint-blue)", color: "var(--kingfisher-text)" };
  return (
    <div role="status" aria-live="polite"
      style={{
        position: "sticky", top: 0, zIndex: 50, ...look,
        padding: "calc(env(safe-area-inset-top) + 10px) 16px 10px",
        display: "flex", alignItems: "center", justifyContent: "center", gap: 10,
        fontSize: 16, fontWeight: 600, lineHeight: 1.35, textAlign: "left",
      }}>
      <span style={{ flexShrink: 0, display: "flex" }}>{banner.icon}</span>
      <span>{banner.text}</span>
    </div>
  );
}

const svg = { width: 22, height: 22, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2.2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };
function IconCloudOff() {
  return <svg {...svg}><path d="M3 3l18 18" /><path d="M18 18H7a4.6 4.4 0 0 1-.9-8.7" /><path d="M9.4 6.2A5 4.5 0 0 1 18 10h1a3.5 3.5 0 0 1 2.2 6.2" /></svg>;
}
function IconSync() {
  return <svg {...svg}><path d="M20 11A8.1 8.1 0 0 0 4.5 9M4 5v4h4" /><path d="M4 13a8.1 8.1 0 0 0 15.5 2m.5 4v-4h-4" /></svg>;
}
function IconCheckSmall() {
  return <svg {...svg}><path d="M5 12l5 5L20 7" /></svg>;
}
function IconAlert() {
  return <svg {...svg}><circle cx="12" cy="12" r="9" /><path d="M12 8v4" /><path d="M12 16h.01" /></svg>;
}
