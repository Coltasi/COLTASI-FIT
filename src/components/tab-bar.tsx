"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { IconApple, IconKettlebell, IconLotus, IconSun, IconTrend } from "./icons";

/** Bottom bar: every tab has its own colour tile; the Coach tab is the Coltasi bird. The current tab gets a ring. */
const TABS: { href: string; label: string; color: string; icon: ReactNode; match: (p: string) => boolean }[] = [
  { href: "/", label: "Today", color: "#d0612f", icon: <IconSun size={22} />, match: (p) => p === "/" || p.startsWith("/sleep") || p.startsWith("/settings") || p.startsWith("/steps") },
  { href: "/train", label: "Train", color: "#2387a6", icon: <IconKettlebell size={22} />, match: (p) => p.startsWith("/train") },
  { href: "/food", label: "Food", color: "#27836b", icon: <IconApple size={22} />, match: (p) => p.startsWith("/food") },
  { href: "/progress", label: "Stats", color: "#5b5f97", icon: <IconTrend size={22} />, match: (p) => p.startsWith("/progress") },
  { href: "/mind", label: "Mind", color: "#9a4a7a", icon: <IconLotus size={22} />, match: (p) => p.startsWith("/mind") },
  // eslint-disable-next-line @next/next/no-img-element
  { href: "/coach", label: "Coach", color: "#17315a", icon: <img src="/brand/coltasi-bird.svg" alt="" width={26} height={26} className="tab-bird" />, match: (p) => p.startsWith("/coach") },
];

export function TabBar() {
  const path = usePathname();
  // Secondary pages are focused tasks with their own back button: no tab bar.
  if (path.startsWith("/settings/") || path.startsWith("/mind/")) return null;
  return (
    <nav className="tabbar" aria-label="Main">
      {TABS.map(({ href, label, color, icon, match }) => {
        const on = match(path);
        return (
          <Link key={href} href={href} className={`tab${on ? " on" : ""}`} aria-current={on ? "page" : undefined}>
            <span className="tab-chip" style={{ background: color, boxShadow: on ? `0 0 0 2.5px #fff, 0 0 0 4.5px ${color}` : "none" }}>{icon}</span>
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
