import Link from "next/link";
import type { ReactNode } from "react";
import type { BurnCheck } from "@/lib/burn-check";
import { fmtDate } from "@/lib/dates";
import { unit, w, type Units } from "@/lib/units";

const TITLE = {
  agrees: "Your weight agrees with it",
  flat: "This may be reading high",
  slow: "This may be reading high",
} as const;

/** "How your burn is worked out" when the burn syncs from Garmin. `suggest` (the new-target button) only shows when nothing contradicts the burn. */
export function BurnCard({ check, units, suggest }: { check: BurnCheck | null; units: Units; suggest: ReactNode }) {
  const c = check;
  const good = c?.state === "agrees" || c?.state === "fat-down";
  const title = !c ? null : c.state !== "fat-down" ? TITLE[c.state]
    : Math.abs(c.weightLostKg) < 0.5 ? "The scale is flat, but fat is down" : "Fat is down more than the scale shows";
  return (
    <details className="card" style={{ padding: 0, overflow: "hidden", borderRadius: 16 }}>
      <summary style={{ listStyle: "none", cursor: "pointer", minHeight: 64, padding: "12px 20px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, color: "var(--navy)" }}>
        <span style={{ fontSize: 17, fontWeight: 700 }}>How your burn is worked out</span>
        <svg className="chev" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden style={{ flexShrink: 0 }}>
          <path d="M6 9l6 6 6-6" />
        </svg>
      </summary>
      <div style={{ padding: "4px 20px 20px", display: "grid", gap: 20, color: "var(--navy)" }}>
        <p style={{ fontSize: 16, lineHeight: 1.5 }}>The 14-day average from your Garmin.</p>
        {c ? (
          <div style={{ borderTop: "1px solid var(--line-soft)", paddingTop: 20, display: "grid", gap: 14 }}>
            <div>
              <p style={{ fontSize: 17, fontWeight: 700, color: good ? "var(--pill-good-fg)" : "var(--bad-text)" }}>{title}</p>
              {c.state === "agrees" ? null : <p style={{ fontSize: 16, color: "var(--muted)", marginTop: 5 }}>Since {fmtDate(c.from)}</p>}
            </div>
            {c.state === "agrees" ? null : (
              <>
                <Bar label="Expected loss" kg={c.expectedKg} of={c.expectedKg} color="var(--kingfisher)" units={units} />
                <Bar label="Fat lost" kg={c.fatLostKg} of={c.expectedKg} color="var(--ember)" units={units} />
                <Bar label="Scale weight lost" kg={c.weightLostKg} of={c.expectedKg} color="var(--ember)" units={units} />
                {c.creatine ? <p style={{ fontSize: 16, lineHeight: 1.5 }}>Creatine water can hide fat loss on the scale.</p> : null}
                {good ? null : (
                  <>
                    <p style={{ fontSize: 16, lineHeight: 1.5 }}>You&apos;ve lost less than this burn predicts. Garmin may be off, or some food isn&apos;t logged.</p>
                    <Link prefetch={false} href="/food" className="btn">Check food log</Link>
                  </>
                )}
              </>
            )}
          </div>
        ) : null}
        {!c || c.state === "agrees" ? suggest : null}
      </div>
    </details>
  );
}

function Bar({ label, kg, of, color, units }: { label: string; kg: number; of: number; color: string; units: Units }) {
  const amount = w(Math.abs(kg), units);
  return (
    <div>
      <p style={{ display: "flex", justifyContent: "space-between", gap: 12, fontSize: 16 }}>
        <span>{label}</span>
        <span className="num" style={{ fontWeight: 700, whiteSpace: "nowrap" }}>{kg < 0 && amount !== "0" ? "Up " : ""}{amount} {unit(units)}</span>
      </p>
      <div aria-hidden style={{ height: 12, borderRadius: 6, background: "var(--track)", marginTop: 8, overflow: "hidden" }}>
        <div style={{ width: `${Math.max(0, Math.min(100, (kg / of) * 100))}%`, height: "100%", background: color }} />
      </div>
    </div>
  );
}
