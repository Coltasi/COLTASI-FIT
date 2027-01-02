"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { IconBack, IconX } from "@/components/icons";
import { dayName, type Call } from "@/lib/check-call";

export type ChartDay = { day: string; bar: number | null; hot?: boolean; dot: number | null };

/** Bars with a line of dots over them. Today's dot is a dashed gap until it's answered. Tap a day for its numbers. */
function CheckChart({ days, dotMax, showDots, selected, onSelect, label }: {
  days: ChartDay[]; dotMax: number; showDots: boolean; selected: number | null; onSelect: (i: number | null) => void; label: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const read = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const n = days.length, last = n - 1;
  let inner: ReactNode = null;
  if (size && size.w > 0 && size.h > 60) {
    const { w, h } = size, gap = 8, bw = (w - gap * (n - 1)) / n, base = h - 26, room = base - 18;
    const top = Math.max(...days.map((d) => d.bar ?? 0), 1);
    const x = (i: number) => i * (bw + gap), cx = (i: number) => x(i) + bw / 2;
    const y = (v: number) => base - 24 - ((v - 1) / (dotMax - 1)) * (room - 46);
    const runs: string[][] = [[]];
    days.forEach((d, i) => { if (d.dot == null) runs.push([]); else runs[runs.length - 1].push(`${cx(i)},${y(d.dot)}`); });
    inner = (
      <svg viewBox={`0 0 ${w} ${h}`} role="group" aria-label={label}>
        {days.map((d, i) => (
          <g key={d.day} opacity={selected == null || selected === i ? 1 : 0.45}>
            {d.bar ? <rect x={x(i)} y={base - (d.bar / top) * room} width={bw} height={(d.bar / top) * room} rx={8} fill={d.hot ? "var(--ck-hot)" : "var(--ck-bar)"} /> : null}
            <text x={cx(i)} y={h - 5} textAnchor="middle" fontWeight={i === last || selected === i ? 700 : 600}>{dayName(d.day)[0]}</text>
          </g>
        ))}
        {showDots ? (
          <>
            {runs.filter((r) => r.length > 1).map((r) => <polyline key={r[0]} points={r.join(" ")} fill="none" stroke="var(--ck-dot)" strokeWidth={3.5} strokeLinejoin="round" strokeLinecap="round" />)}
            {days.map((d, i) => d.dot != null
              ? <circle key={i === last ? `t${d.dot}` : d.day} className={i === last ? "ck-pop" : undefined} cx={cx(i)} cy={y(d.dot)} r={i === last ? 13 : 7.5} fill="var(--ck-dot)" stroke="var(--ck-top)" strokeWidth={3.5} />
              : i === last ? <circle key="gap" cx={cx(i)} cy={y((dotMax + 1) / 2)} r={13} fill="var(--ck-top)" stroke="var(--ck-dot)" strokeWidth={3} strokeDasharray="5 5" /> : null)}
          </>
        ) : null}
        {days.map((d, i) => (
          <rect key={d.day} x={x(i) - gap / 2} y={0} width={bw + gap} height={h} fill="transparent" role="button" tabIndex={0} aria-label={dayName(d.day)} aria-pressed={selected === i} style={{ cursor: "pointer" }}
            onClick={() => onSelect(selected === i ? null : i)}
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelect(selected === i ? null : i); } }} />
        ))}
      </svg>
    );
  }
  return <div ref={box} className="ck-chart">{inner}</div>;
}

export type KeyItem = { label: string; color: "bar" | "hot" | "dot" };

/** The one screen both check-ins share: your own numbers on top, one question at a time below. */
export function CheckShell({ tone, call, days, dotMax, showDots = true, say, keys, chartLabel, small, room = "full", tabs, head, onClose, children }: {
  tone: "am" | "pm"; call: Call; days: ChartDay[]; dotMax: number; showDots?: boolean;
  /** What a tapped day says, in place of the line under the headline. */
  say: (d: ChartDay) => string;
  keys: KeyItem[]; chartLabel: string;
  /** The closing headline is a sentence, so it's set a little smaller. */
  small?: boolean;
  /** How much the strip below needs: "mid" shrinks the chart, "none" hides it. */
  room?: "full" | "mid" | "none";
  /** The tab bar is showing (the offline copy). */
  tabs?: boolean;
  head?: ReactNode; onClose: () => void; children: ReactNode;
}) {
  const [sel, setSel] = useState<number | null>(null);
  return (
    <main className={`ck ${tone}${tabs ? " tabs" : ""}`} data-room={room}>
      <div className="ck-top">
        <div className="ck-bar">
          <p>{call.eyebrow}</p>
          {head}
          <button type="button" className="ck-x" aria-label="Close" onClick={onClose}><IconX size={18} /></button>
        </div>
        <h1 className={small ? "s" : undefined}>{call.title}</h1>
        <p className="ck-line" aria-live="polite">{sel != null && room !== "none" ? say(days[sel]) : call.line}</p>
        <CheckChart days={days} dotMax={dotMax} showDots={showDots} selected={sel} onSelect={setSel} label={chartLabel} />
        <div className="ck-key">{keys.map((k) => <span key={k.label}><i style={{ background: `var(--ck-${k.color})`, borderRadius: k.color === "dot" ? "50%" : 4 }} />{k.label}</span>)}</div>
      </div>
      <div className="ck-low">{children}</div>
    </main>
  );
}

/** One question: back, the words, and how far along you are. */
export function Ask({ q, n, of, onBack, children }: { q: string; n: number; of: number; onBack?: () => void; children: ReactNode }) {
  return (
    <section className="ck-ask" aria-label={q}>
      <div className="ck-q">
        {onBack ? <button type="button" className="ck-back" aria-label="Back" onClick={onBack}><IconBack size={22} /></button> : null}
        <h2>{q}</h2>
        <span>{n} of {of}</span>
      </div>
      {children}
    </section>
  );
}

export function Choices<T extends string | number>({ label, options, value, onPick, five }: { label: string; options: { v: T; l: string }[]; value: T | null; onPick: (v: T) => void; five?: boolean }) {
  return (
    <div className={`ck-seg${five ? " five" : ""}${options.every((o) => o.l.length === 1) ? " num" : ""}`} role="radiogroup" aria-label={label}>
      {options.map((o) => <button key={o.v} type="button" role="radio" aria-checked={value === o.v} onClick={() => onPick(o.v)}>{o.l}</button>)}
    </div>
  );
}

/** Long enough to see your dot land, short enough not to wait for. */
export const LAND_MS = 550;
