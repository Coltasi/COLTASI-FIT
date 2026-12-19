"use client";

import type { CSSProperties } from "react";

/** "7 h 32 min" from decimal hours, to the minute. */
export function fmtSleep(hours: number): string {
  const total = Math.round(hours * 60);
  return `${Math.floor(total / 60)} h ${String(total % 60).padStart(2, "0")} min`;
}

const box: CSSProperties = {
  width: 84, height: 60, borderRadius: 14, border: "1px solid var(--line-strong)", background: "var(--bg)",
  fontSize: 30, fontWeight: 700, textAlign: "center", color: "var(--navy)", fontFamily: "inherit",
};

/** Type hours and minutes. Value is decimal hours, held to the minute. */
export function SleepDuration({ hours, onChange }: { hours: number; onChange: (h: number) => void }) {
  const total = Math.round(hours * 60);
  const h = Math.floor(total / 60);
  const m = total % 60;
  const set = (nh: number, nm: number) => {
    const hh = Math.min(14, Math.max(0, nh));
    const mm = Math.min(59, Math.max(0, nm));
    onChange(Math.round(((hh * 60 + mm) / 60) * 1000) / 1000);
  };
  const num = (v: string) => (v === "" ? 0 : parseInt(v.replace(/\D/g, ""), 10) || 0);
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 10 }}>
      <input aria-label="Hours asleep" inputMode="numeric" pattern="[0-9]*" value={h} onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => set(num(e.target.value), m)} style={box} />
      <span className="cap" style={{ fontWeight: 600, fontSize: 16 }}>h</span>
      <input aria-label="Minutes asleep" inputMode="numeric" pattern="[0-9]*" value={String(m).padStart(2, "0")} onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => set(h, num(e.target.value))} style={box} />
      <span className="cap" style={{ fontWeight: 600, fontSize: 16 }}>min</span>
    </div>
  );
}
