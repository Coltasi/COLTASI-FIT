"use client";

import { useRef, useState, type PointerEvent } from "react";
import { IconChevron } from "@/components/icons";
import { fmtDate, fmtTick } from "@/lib/dates";
import { mean, onTarget, trendBars, type MacroDay, type MacroKey, type Step, type TrendBar, type TrendKey } from "@/lib/food-trends";

const H = 220;
const OTHER = "#6f83a3";
// EU label order: fat, carbs, protein. Same colours as the macro bars on the Food card, picked for navy.
const MACROS: { k: MacroKey; l: string; c: string }[] = [
  { k: "fat", l: "Fat", c: "#f2ebd7" },
  { k: "carbs", l: "Carbs", c: "#5cc0d8" },
  { k: "protein", l: "Protein", c: "#ec8a57" },
];
const n0 = (v: number) => Math.round(v).toLocaleString("en-US");
/** "December 28th": the year is left off because the range already says when. */
const short = (iso: string) => fmtDate(iso).split(",")[0];
const monthOf = (iso: string) => fmtDate(iso).split(" ")[0];

/** Food trends: each day's calories stacked by macro. Tap a macro row to chart it alone against its target, or a bar for that day. */
export function MacroTrends({ days, from, to, step, targets }: {
  days: MacroDay[]; from: string; to: string; step: Step; targets: Record<TrendKey, number | null>;
}) {
  const [macro, setMacro] = useState<MacroKey | null>(null);
  const [sel, setSel] = useState<string | null>(null);

  const inRange = days.filter((d) => d.day >= from && d.day <= to);
  const bars = trendBars(inRange, from, to, step);
  // A bar picked in another range simply stops being selected.
  const picked = bars.find((b) => b.key === sel) ?? null;
  const k: TrendKey = macro ?? "kcal";
  const unit = macro ? "g" : "kcal";
  const target = targets[k];
  const name = macro ? MACROS.find((m) => m.k === macro)!.l : "Calories";
  const top = Math.max(target ?? 0, ...bars.map((b) => b[k] ?? 0)) * 1.06 || 1;

  // Fingers are wider than a day's bar: the whole chart is one touch area. A tap picks the day under it (again to clear),
  // a sideways slide runs through the days, and an up-down swipe still scrolls the page (the browser cancels the pointer).
  const press = useRef<{ x: number; slid: boolean } | null>(null);
  const keyAt = (e: PointerEvent<HTMLElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const i = Math.floor(((e.clientX - box.left) / box.width) * bars.length);
    return bars[Math.min(bars.length - 1, Math.max(0, i))].key;
  };
  const touch = {
    onPointerDown: (e: PointerEvent<HTMLElement>) => { if (e.isPrimary && e.button === 0) press.current = { x: e.clientX, slid: false }; },
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      const p = press.current;
      if (!p || !e.isPrimary || (!p.slid && Math.abs(e.clientX - p.x) < 8)) return;
      if (!p.slid) { p.slid = true; e.currentTarget.setPointerCapture(e.pointerId); }
      setSel(keyAt(e));
    },
    onPointerUp: (e: PointerEvent<HTMLElement>) => {
      const p = press.current;
      if (!p || !e.isPrimary) return;
      press.current = null;
      const key = keyAt(e);
      setSel(!p.slid && picked?.key === key ? null : key);
    },
    onPointerCancel: () => { press.current = null; },
  };

  const scored = inRange.map((d) => onTarget(k, d[k], target)).filter((x): x is boolean => x != null);
  const hits = scored.filter(Boolean).length;
  const value = picked ? picked[k] : mean(inRange.map((d) => d[k]));
  const barName = (b: TrendBar) => (step === "day" ? short(b.key) : step === "week" ? `Week of ${short(b.key)}` : monthOf(b.key));
  const sub = picked || macro === "carbs"
    ? (target ? `Target ${n0(target)} ${unit}` : null)
    : scored.length ? `${hits} of ${scored.length} days ${macro === "protein" ? "hit target" : "within target"}` : null;
  const hasOther = !macro && bars.some((b) => (b.stack?.other ?? 0) >= 1);

  return (
    <section className="feature" aria-label="Calories and macros over time" style={{ padding: 18, gap: 16, borderRadius: 20 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
        <div aria-live="polite" aria-atomic="true" style={{ minWidth: 0 }}>
          <p style={{ fontSize: 16, fontWeight: 600, color: "var(--on-navy-muted)" }}>
            {picked ? `${barName(picked)}${step === "day" ? "" : ", average"}` : `${name}, average a day`}
          </p>
          <p className="num" style={{ fontSize: 44, fontWeight: 800, lineHeight: 1.2 }}>
            {value == null ? "–" : n0(value)}<span style={{ fontSize: 18, fontWeight: 700 }}> {unit}</span>
          </p>
          {sub ? <p style={{ fontSize: 16, fontWeight: 600, color: "var(--on-navy-muted)" }}>{sub}</p> : null}
        </div>
        {macro ? <button type="button" className="btn2" style={{ background: "#fff", color: "var(--ink-fixed)", fontSize: 16 }} onClick={() => setMacro(null)}>Show all</button> : null}
      </div>

      {inRange.length ? (
        <div>
          <div style={{ position: "relative", height: H }} role="group" aria-label={`${name} per ${step}${target ? `. Dashed line is your target of ${n0(target)} ${unit}` : ""}`}>
            <div {...touch} style={{ display: "grid", gridTemplateColumns: `repeat(${bars.length}, minmax(0,1fr))`, height: "100%", marginRight: 56, touchAction: "pan-y", userSelect: "none", WebkitUserSelect: "none" }}>
              {bars.map((b) => {
                const v = b[k];
                const missed = macro != null && onTarget(k, v, target) === false;
                return (
                  <button key={b.key} type="button" aria-pressed={picked?.key === b.key} onClick={(e) => { if (e.detail === 0) setSel(picked?.key === b.key ? null : b.key); /* keyboard only: touch and mouse are handled above */ }}
                    aria-label={`${barName(b)}: ${v == null ? "no full day logged" : `${n0(v)} ${unit}`}`}
                    style={{ height: "100%", minWidth: 0, padding: bars.length > 20 ? "0 1.5px" : "0 4px", border: 0, background: "none", cursor: "pointer", display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
                    <span style={{ display: "flex", flexDirection: "column", width: "100%", maxWidth: 36, height: v == null ? 3 : `${(v / top) * 100}%`, minHeight: 3, borderRadius: "4px 4px 0 0", overflow: "hidden",
                      background: v == null ? "var(--navy-2)" : macro ? MACROS.find((m) => m.k === macro)!.c : OTHER,
                      opacity: picked && picked.key !== b.key ? 0.35 : missed ? 0.38 : 1 }}>
                      {!macro && b.stack ? <Segments b={b} /> : null}
                    </span>
                  </button>
                );
              })}
            </div>
            {target ? (
              <>
                <div aria-hidden style={{ position: "absolute", left: 0, right: 56, bottom: `${(target / top) * 100}%`, borderTop: "2px dashed #fff", pointerEvents: "none" }} />
                <span aria-hidden className="num" style={{ position: "absolute", right: 0, bottom: `${(target / top) * 100}%`, transform: "translateY(50%)", fontSize: 16 }}>{n0(target)}</span>
              </>
            ) : null}
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 12, marginTop: 8, marginRight: step === "day" ? 56 : 0, fontSize: 15, whiteSpace: "nowrap", color: "var(--on-navy-muted)" }}>
            <span>{step === "month" ? monthOf(bars[0].key) : fmtTick(bars[0].key)}</span>
            <span>{step === "day" ? fmtTick(to) : step === "week" ? "Weekly averages" : "Monthly averages"}</span>
          </div>
        </div>
      ) : <p style={{ fontSize: 17, color: "var(--on-navy-muted)" }}>No full days logged in this period yet.</p>}

      <div>
        {MACROS.map((m) => {
          const g = picked ? picked[m.k] : mean(inRange.map((d) => d[m.k]));
          return (
            <button key={m.k} type="button" aria-pressed={macro === m.k} onClick={() => setMacro(macro === m.k ? null : m.k)}
              style={{ width: "100%", minHeight: 56, display: "flex", alignItems: "center", gap: 12, padding: "12px 0", border: 0, borderTop: "1px solid var(--navy-2)", background: "none", color: "#fff", font: "inherit", textAlign: "left", cursor: "pointer" }}>
              <i aria-hidden style={{ width: 16, height: 16, borderRadius: 4, background: m.c, flexShrink: 0 }} />
              <span style={{ flex: 1, fontSize: 18, fontWeight: macro === m.k ? 800 : 600 }}>{m.l}</span>
              <span className="num" style={{ fontSize: 22, fontWeight: 800, whiteSpace: "nowrap" }}>{g == null ? "–" : `${n0(g)} g`}</span>
              {targets[m.k] ? <span style={{ fontSize: 16, color: "var(--on-navy-muted)", minWidth: 72, textAlign: "right", whiteSpace: "nowrap" }}>of {n0(targets[m.k]!)} g</span> : null}
              <IconChevron size={18} />
            </button>
          );
        })}
        {hasOther ? (
          <p style={{ display: "flex", alignItems: "center", gap: 12, borderTop: "1px solid var(--navy-2)", paddingTop: 14, fontSize: 16, color: "var(--on-navy-muted)" }}>
            <i aria-hidden style={{ width: 16, height: 16, borderRadius: 4, background: OTHER, flexShrink: 0 }} />Calories with no macros logged
          </p>
        ) : null}
      </div>
    </section>
  );
}

/** Top to bottom: unexplained calories, fat, carbs, protein. */
function Segments({ b }: { b: TrendBar }) {
  const s = b.stack!;
  return (
    <>
      <span style={{ flex: `${s.other} 0 0px`, background: OTHER }} />
      {MACROS.map((m) => <span key={m.k} style={{ flex: `${s[m.k]} 0 0px`, background: m.c }} />)}
    </>
  );
}
