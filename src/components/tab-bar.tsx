"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type CSSProperties, type ReactNode } from "react";
import { IconApple, IconCamera, IconGlass, IconKettlebell, IconPlus, IconSun, IconTrend, IconMoon, IconBolt, IconFood } from "./icons";
import { Sheet } from "./sheet";

/**
 * Bottom bar: four tabs plus a Log button in the middle. One colour only: the current tab
 * gets a terracotta tile, the rest are plain navy icons. Log opens a sheet with every kind of entry, two taps from anywhere.
 */
const TABS: { href: string; label: string; color: string; icon: ReactNode; match: (p: string) => boolean }[] = [
  { href: "/", label: "Today", color: "#c25a33", icon: <IconSun size={22} />, match: (p) => p === "/" || p.startsWith("/settings") || p.startsWith("/coach") || p.startsWith("/checkin") || p.startsWith("/sleep") || p.startsWith("/steps") },
  { href: "/train", label: "Train", color: "#2387a6", icon: <IconKettlebell size={22} />, match: (p) => p.startsWith("/train") },
  { href: "/food", label: "Food", color: "#27836b", icon: <IconApple size={22} />, match: (p) => p.startsWith("/food") },
  { href: "/progress", label: "Progress", color: "#5b5f97", icon: <IconTrend size={22} />, match: (p) => p.startsWith("/progress") || p.startsWith("/mind") },
];

// Each tile has its own brand colour: a solid icon chip on a light tint of the same colour.
const LOG: { href: string; title: string; sub: string; icon: ReactNode; color: string; hero?: boolean }[] = [
  { href: "/food/add", title: "Food", sub: "Photo, search or saved", icon: <IconFood size={22} />, color: "var(--rust)", hero: true },
  { href: "/train", title: "Workout", sub: "Start or resume", icon: <IconKettlebell size={22} />, color: "var(--kingfisher)" },
  { href: "/checkin", title: "Check-in", sub: "Sleep, mood, supplements", icon: <IconSun size={22} />, color: "var(--ember)" },
  { href: "/mind#evening", title: "Evening check-in", sub: "4 taps: how today went", icon: <IconMoon size={22} />, color: "#5b5f97" },
  { href: "/progress/body#weigh-in", title: "Weigh-in", sub: "Mon, Wed, Fri", icon: <IconBolt size={22} />, color: "var(--jade)" },
  { href: "/progress/scan", title: "Tanita scan", sub: "Photo of the screen", icon: <IconCamera size={22} />, color: "var(--navy)" },
  { href: "/steps", title: "Steps", sub: "Today's total", icon: <IconTrend size={22} />, color: "var(--kingfisher)" },
  { href: "/sleep", title: "Sleep only", sub: "Last night", icon: <IconMoon size={22} />, color: "var(--navy)" },
  { href: "/food/add/drink", title: "Drink", sub: "When you have one", icon: <IconGlass size={22} />, color: "var(--crimson)" },
];

export function TabBar() {
  const path = usePathname();
  const [logOpen, setLogOpen] = useState(false);
  // Focused tasks (a workout, a form) have their own close or back button: no tab bar.
  if (path.startsWith("/settings/") || path.startsWith("/mind/") || path.startsWith("/checkin") || path.startsWith("/train/session/")) return null;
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
          <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0,1fr))", gap: 10 }}>
            {LOG.map((l) => (
              <Link key={l.title} href={l.href} prefetch={false} onClick={() => setLogOpen(false)} className={`logtile${l.hero ? " hero" : ""}`} style={{ "--c": l.color } as CSSProperties}>
                <span className="logtile-ic">{l.icon}</span>
                <span className="logtile-t">{l.title}</span>
                <span className="logtile-s">{l.sub}</span>
              </Link>
            ))}
          </div>
        </Sheet>
      ) : null}
    </>
  );
}
