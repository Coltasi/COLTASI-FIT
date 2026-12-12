"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { IconApple, IconCamera, IconKettlebell, IconPlus, IconSun, IconTrend, IconMoon, IconFood, IconScale, IconShoe } from "./icons";
import { getLogDue, type LogDue } from "@/app/actions/log-due";
import { Sheet } from "./sheet";
import { CoachMark } from "./ui";
import { dueFromPhone } from "@/lib/offline/me";
import { getState, load } from "@/lib/offline/outbox";
import { isMeOp } from "@/lib/offline/types";

/**
 * Bottom bar: four tabs plus a Log button in the middle. One colour only: the current tab
 * gets a terracotta tile, the rest are plain navy icons. Log opens a sheet with every kind of entry, two taps from anywhere.
 */
const TABS: { href: string; label: string; color: string; icon: ReactNode; match: (p: string) => boolean }[] = [
  { href: "/", label: "Today", color: "#c25a33", icon: <IconSun size={22} />, match: (p) => p === "/" || p.startsWith("/settings") || p.startsWith("/coach") || p.startsWith("/checkin") || p.startsWith("/sleep") || p.startsWith("/steps") || p.startsWith("/log") },
  { href: "/train", label: "Train", color: "#2387a6", icon: <IconKettlebell size={22} />, match: (p) => p.startsWith("/train") },
  { href: "/food", label: "Food", color: "#27836b", icon: <IconApple size={22} />, match: (p) => p.startsWith("/food") },
  { href: "/progress", label: "Progress", color: "#5b5f97", icon: <IconTrend size={22} />, match: (p) => p.startsWith("/progress") || p.startsWith("/mind") },
];

// Each tile has its own brand colour: a solid icon chip on a light tint of the same colour.
/** Log sheet: Food on top, then whatever is due today (navy), then the rest (blue). */
type LogItem = { key: keyof LogDue | "workout" | "tanita" | "steps"; href: string; title: string; icon: ReactNode };
const LOG: LogItem[] = [
  { key: "workout", href: "/train", title: "Workout", icon: <IconKettlebell size={20} /> },
  { key: "weigh", href: "/progress/body#weigh-in", title: "Weigh-in", icon: <IconScale size={20} /> },
  { key: "morning", href: "/checkin", title: "Morning", icon: <IconSun size={20} /> },
  { key: "evening", href: "/mind#evening", title: "Evening", icon: <IconMoon size={20} /> },
  { key: "tanita", href: "/progress/scan", title: "Tanita", icon: <IconCamera size={20} /> },
  { key: "steps", href: "/steps", title: "Steps", icon: <IconShoe size={20} /> },
];

export function TabBar() {
  const path = usePathname();
  const [logOpen, setLogOpen] = useState(false);
  const [due, setDue] = useState<LogDue | null>(null);
  // Ask what's due each time the sheet opens, so it's never stale.
  useEffect(() => {
    if (!logOpen) return;
    let live = true;
    const show = (d: LogDue | null) => { if (live && d) setDue(d); };
    const fromPhone = () => dueFromPhone().then(show);
    // With no signal, or with entries still waiting to send, the phone knows better than the server.
    void load().then(() => {
      const waiting = getState().items.some((q) => isMeOp(q.op));
      if (navigator.onLine === false || waiting) return fromPhone();
      return getLogDue().then(show).catch(fromPhone);
    });
    return () => { live = false; };
  }, [logOpen]);
  // Focused tasks (a workout, a form) have their own close or back button: no tab bar.
  if (path.startsWith("/settings/") || path.startsWith("/mind/") || path.startsWith("/checkin") || path.startsWith("/train/session/") || path.startsWith("/coach/chat")) return null;
  const tab = ({ href, label, icon, match }: (typeof TABS)[number]) => {
    const on = match(path);
    return (
      <Link key={href} href={href} className={`tab${on ? " on" : ""}`} aria-current={on ? "page" : undefined}>
        <span className="tab-chip" style={{ background: on ? "var(--rust)" : "transparent", color: on ? "#fff" : "var(--navy)" }}>{icon}</span>
        {label}
      </Link>
    );
  };
  return (
    <>
      <nav className="tabbar" aria-label="Main">
        {TABS.slice(0, 2).map(tab)}
        <button type="button" className="tab tab-log" onClick={() => setLogOpen(true)} aria-haspopup="dialog">
          <span className="log-fab"><IconPlus size={28} /></span>
          Log
        </button>
        {TABS.slice(2).map(tab)}
      </nav>
      {logOpen ? (
        <Sheet title="Log" onClose={() => setLogOpen(false)}>
          <Link href="/food/add" prefetch={false} onClick={() => setLogOpen(false)} className="btn" style={{ height: 56, width: "100%", gap: 10, textDecoration: "none" }}>
            <IconFood size={22} />Food
          </Link>
          <Link href="/coach/chat" prefetch={false} onClick={() => setLogOpen(false)} className="logbtn due" style={{ width: "100%" }}>
            <CoachMark size={24} />Talk to Coach
          </Link>
          {(() => {
            const isDue = (l: LogItem) => !!due && l.key in due && due[l.key as keyof LogDue];
            const now = LOG.filter(isDue), rest = LOG.filter((l) => !isDue(l));
            const btn = (l: LogItem, navy: boolean) => (
              <Link key={l.key} href={l.href} prefetch={false} onClick={() => setLogOpen(false)} className={`logbtn${navy ? " due" : ""}`}>
                {l.icon}{l.title}
              </Link>
            );
            return (
              <>
                {now.length ? (
                  <div style={{ display: "grid", gap: 8 }}>
                    <p className="cap">Due today</p>
                    <div className="logrow">{now.map((l) => btn(l, true))}</div>
                  </div>
                ) : null}
                <div style={{ display: "grid", gap: 8 }}>
                  {now.length ? <p className="cap">Anytime</p> : null}
                  <div className="logrow">{rest.map((l) => btn(l, false))}</div>
                </div>
              </>
            );
          })()}
        </Sheet>
      ) : null}
    </>
  );
}
