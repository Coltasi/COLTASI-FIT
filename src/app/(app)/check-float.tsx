"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { IconMoon, IconSun, IconX } from "@/components/icons";

const EVENT = "check-float";
const listen = (f: () => void) => { window.addEventListener(EVENT, f); return () => window.removeEventListener(EVENT, f); };

/**
 * The check-in, floating over Today only while it's due. The X hides it until the app is next opened;
 * the Log button still lists it.
 */
export function CheckFloat({ id, href, title, status, evening }: { id: string; href: string; title: string; status: string; evening: boolean }) {
  const key = `check-hidden:${id}`;
  const hidden = useSyncExternalStore(listen, () => { try { return sessionStorage.getItem(key) === "1"; } catch { return false; } }, () => true);
  if (hidden) return null;
  const hide = () => {
    try { sessionStorage.setItem(key, "1"); } catch { /* storage blocked: it just stays */ }
    window.dispatchEvent(new Event(EVENT));
  };
  return (
    <div className="checkfloat" role="region" aria-label={title}>
      <Link prefetch={false} href={href as never} className="checkfloat-go">
        {evening ? <IconMoon size={26} /> : <IconSun size={26} />}
        <span style={{ minWidth: 0 }}>
          <span className="disp" style={{ display: "block", fontSize: 17, fontWeight: 800, lineHeight: 1.2 }}>{title}</span>
          <span style={{ display: "block", fontSize: 15, fontWeight: 600, lineHeight: 1.3 }}>{status}</span>
        </span>
      </Link>
      <button type="button" aria-label="Hide for now" onClick={hide} className="checkfloat-x"><IconX size={18} /></button>
    </div>
  );
}
