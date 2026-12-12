"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { addDays, daysBetween, fmtMonth, fmtShort } from "@/lib/dates";
import { unit, type Units } from "@/lib/units";

export type MetricKey = "weight" | "muscle" | "water" | "fat";
/** One reading: as a mass in kg and as a % of body weight (null when it can't be worked out). */
export type CompPoint = { d: string; kg: number | null; pct: number | null; src: "scan" | "weigh-in" };

/** Three things worth watching: weight (kg/lb), body fat and muscle. Body fat and muscle can each be shown
 * as a mass or as a % of body weight (default %: in a cut, % says whether muscle is being kept). Units come from Settings. */
/** `color` is the whole card's background when that metric is selected; text and the chart sit on it in white. */
type Mode = "kg" | "pct";
type Metric = { key: MetricKey; label: string; mode: Mode; toggle: boolean; color: string; goodDown: boolean };
const METRICS: Metric[] = [
  { key: "weight", label: "Weight", mode: "kg", toggle: false, color: "var(--navy-fill)", goodDown: true },
  { key: "fat", label: "Body fat", mode: "pct", toggle: true, color: "var(--rust)", goodDown: true },
  { key: "muscle", label: "Muscle", mode: "pct", toggle: true, color: "var(--kingfisher)", goodDown: false },
];
const STORE_KEY = "coltasi.bodycomp.selected";
/** "All" overlays the three as change in mass since one shared starting scan, so they share an honest axis. */
const ALL_COLOR = "var(--navy-fill)";
const LINES = [
  { key: "weight", label: "Weight", color: "rgba(255,255,255,.55)" },
  { key: "fat", label: "Fat", color: "#ff9a6b" },
  { key: "muscle", label: "Muscle", color: "#6fdcb4" },
] as const;
const MODE_KEY = "coltasi.bodycomp.modes";
const ALL_UNIT_KEY = "coltasi.bodycomp.allunit";
type AllUnit = "kg" | "lb" | "pct";
const RANGES = [{ k: "1m", l: "1M", days: 31 }, { k: "3m", l: "3M", days: 91 }, { k: "1y", l: "1Y", days: 365 }] as const;
type RangeKey = (typeof RANGES)[number]["k"];

/** On the coloured card: light green when moving the right way, light red when not. */
const GOOD = "#7fe0bd", BAD = "#ffb3a6";
const goodColor = (d: number, goodDown: boolean | null) =>
  goodDown == null || Math.abs(d) < 0.05 ? "rgba(255,255,255,.75)" : (d < 0) === goodDown ? GOOD : BAD;

/** A smooth line through the points that never bulges past a real reading (monotone cubic). */
function smoothPath(p: [number, number][]) {
  const slope = p.slice(1).map((q, i) => (q[1] - p[i][1]) / (q[0] - p[i][0] || 1));
  const tan = p.map((_, i) => {
    const a = slope[i - 1] ?? slope[i], b = slope[i] ?? slope[i - 1];
    return a * b > 0 ? (2 * a * b) / (a + b) : 0;
  });
  return p.slice(1).reduce((d, [x, y], i) => {
    const [x0, y0] = p[i], h = (x - x0) / 3;
    return `${d} C${(x0 + h).toFixed(1)},${(y0 + tan[i] * h).toFixed(1)} ${(x - h).toFixed(1)},${(y - tan[i + 1] * h).toFixed(1)} ${x.toFixed(1)},${y.toFixed(1)}`;
  }, `M${p[0][0].toFixed(1)},${p[0][1].toFixed(1)}`);
}

/** Body: pick a metric, see one big number with its change, one chart, and a time range under it. */
export function BodyCompChart({ series: raw, units, weightNote, initial }: {
  series: Record<MetricKey, CompPoint[]>; units: Units;
  /** Weight tab only: weekly rate against the target, coloured green on pace and red off it. */
  weightNote?: { text: string; good: boolean | null } | null;
  initial?: MetricKey;
}) {
  const [range, setRange] = useState<RangeKey>("3m");
  const [selKey, setSelKey] = useState<MetricKey | "all">(initial ?? "weight");
  const [pick, setPick] = useState<string | null>(null);
  /** Unit for the All view. Starts from the Settings unit. */
  const [allUnit, setAllUnit] = useState<AllUnit>(units === "imperial" ? "lb" : "kg");
  const [modes, setModes] = useState<Record<MetricKey, Mode>>(() => Object.fromEntries(METRICS.map((m) => [m.key, m.mode])) as Record<MetricKey, Mode>);
  const svgRef = useRef<SVGSVGElement>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORE_KEY);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- restoring a per-device preference after hydration
      if (!initial && saved && (saved === "all" || METRICS.some((m) => m.key === saved))) setSelKey(saved as MetricKey | "all");
      const u = localStorage.getItem(ALL_UNIT_KEY);
      if (u === "kg" || u === "lb" || u === "pct") setAllUnit(u);
      const m = JSON.parse(localStorage.getItem(MODE_KEY) ?? "null") as Partial<Record<MetricKey, Mode>> | null;
      if (m) setModes((cur) => ({ ...cur, ...Object.fromEntries(Object.entries(m).filter(([k, v]) => METRICS.some((x) => x.key === k && x.toggle) && (v === "kg" || v === "pct"))) }));
    } catch { /* storage unavailable: keep default */ }
  }, [initial]);

  const conv = (kg: number) => (units === "imperial" ? kg * 2.20462 : kg);
  const isPct = (m: Metric) => modes[m.key] === "pct";
  const val = (m: Metric, p: CompPoint) => (isPct(m) ? p.pct! : conv(p.kg!));
  const suffix = (m: Metric) => (isPct(m) ? "%" : unit(units));
  const fmt = (v: number) => { const r = Math.round(v * 10) / 10; return Number.isInteger(r) ? String(r) : r.toFixed(1); };
  const full = useMemo(() => Object.fromEntries(METRICS.map((m) => [m.key,
    raw[m.key].filter((p) => (modes[m.key] === "pct" ? p.pct != null : p.kg != null))])) as Record<MetricKey, CompPoint[]>, [raw, modes]);

  const lastDate = useMemo(() => METRICS.flatMap((m) => full[m.key].map((p) => p.d)).sort().at(-1), [full]);
  const series = useMemo(() => {
    if (!lastDate) return full;
    const cut = addDays(lastDate, -(RANGES.find((r) => r.k === range)?.days ?? 91));
    // Fewer than two points in the window: keep the full history rather than a single dot.
    return Object.fromEntries(METRICS.map((m) => {
      const inRange = full[m.key].filter((p) => p.d >= cut);
      return [m.key, inRange.length >= 2 ? inRange : full[m.key]];
    })) as Record<MetricKey, CompPoint[]>;
  }, [full, range, lastDate]);

  const available = METRICS.filter((m) => series[m.key].length);
  if (!available.length) return null;
  // Dates where one scan has all three masses, inside the chosen range.
  const byDate = (k: MetricKey) => new Map(raw[k].filter((p) => p.src === "scan" && p.kg != null).map((p) => [p.d, p.kg!]));
  const masses = { weight: byDate("weight"), fat: byDate("fat"), muscle: byDate("muscle") };
  const shared = [...masses.weight.keys()].filter((d) => masses.fat.has(d) && masses.muscle.has(d)).sort();
  const cutoff = shared.length ? addDays(shared.at(-1)!, -(RANGES.find((r) => r.k === range)?.days ?? 91)) : "";
  const inWindow = shared.filter((d) => d >= cutoff);
  const allDates = inWindow.length >= 2 ? inWindow : shared;
  const hasAll = allDates.length >= 2;
  const showAll = selKey === "all" && hasAll;
  const sel = available.find((m) => m.key === selKey) ?? available[0];
  const bg = showAll ? ALL_COLOR : sel.color;
  const pts = series[sel.key];
  const first = pts[0];
  const active = pts.find((p) => p.d === pick) ?? pts.at(-1)!;
  const change = val(sel, active) - val(sel, first);

  const select = (k: MetricKey | "all") => {
    setSelKey(k);
    setPick(null);
    try { localStorage.setItem(STORE_KEY, k); } catch { /* ignore */ }
  };
  const setMode = (k: MetricKey, v: Mode) => {
    const next = { ...modes, [k]: v };
    setModes(next);
    setPick(null);
    try { localStorage.setItem(MODE_KEY, JSON.stringify(next)); } catch { /* ignore */ }
  };

  // Chart geometry.
  const W = 340, H = 180, top = 12, bottom = H - 22, left = 8, right = W - 38;
  const vals = pts.map((p) => val(sel, p));
  const lo = Math.floor(Math.min(...vals) - 0.5), hi = Math.ceil(Math.max(...vals) + 0.5);
  const span = daysBetween(first.d, pts.at(-1)!.d) || 1;
  const sx = (d: string) => (pts.length === 1 ? (left + right) / 2 : left + (daysBetween(first.d, d) / span) * (right - left));
  const sy = (v: number) => bottom - ((v - lo) / (hi - lo || 1)) * (bottom - top);
  const ticks = [hi, lo];
  const monthMarks: { d: string; l: string }[] = [];
  for (const p of pts) { const l = fmtMonth(p.d); if (!monthMarks.some((m) => m.l === l)) monthMarks.push({ d: p.d, l }); }
  const months = monthMarks.filter((m, i, a) => i === 0 || sx(m.d) - sx(a[i - 1].d) > 30);

  const onPointer = (e: React.PointerEvent<SVGSVGElement>) => {
    const box = svgRef.current?.getBoundingClientRect();
    if (!box) return;
    const x = ((e.clientX - box.left) / box.width) * W;
    let best = pts[0], dist = Infinity;
    for (const p of pts) { const dd = Math.abs(sx(p.d) - x); if (dd < dist || (dd === dist && p.src === "scan")) { dist = dd; best = p; } }
    setPick(best.d);
  };
  // All view geometry: every line is "change since the first date shown".
  // %: fat and muscle are points of body weight (as on their own tabs); weight is % change.
  const delta = (k: keyof typeof masses, d: string) => {
    const d0 = allDates[0], now = masses[k].get(d)!, then = masses[k].get(d0)!;
    if (allUnit !== "pct") return (now - then) * (allUnit === "lb" ? 2.20462 : 1);
    if (k === "weight") return (now / then - 1) * 100;
    return (now / masses.weight.get(d)! - then / masses.weight.get(d0)!) * 100;
  };
  const allActive = pick && allDates.includes(pick) ? pick : allDates.at(-1)!;
  const deltas = hasAll ? LINES.flatMap((l) => allDates.map((d) => delta(l.key, d))) : [];
  const aLo = Math.min(-1, Math.floor(Math.min(0, ...deltas))), aHi = Math.max(1, Math.ceil(Math.max(0, ...deltas)));
  const aSpan = hasAll ? daysBetween(allDates[0], allDates.at(-1)!) || 1 : 1;
  const AH = 200, aBottom = AH - 30;
  const ax = (d: string) => left + (daysBetween(allDates[0], d) / aSpan) * (W - 2 * left);
  const ay = (v: number) => aBottom - ((v - aLo) / (aHi - aLo)) * (aBottom - top);
  const allMonths: { d: string; l: string }[] = [];
  for (const d of allDates) {
    const l = fmtMonth(d), prev = allMonths.at(-1);
    if (prev?.l !== l && (!prev || ax(d) - ax(prev.d) > 30)) allMonths.push({ d, l });
  }
  const onPointerAll = (e: React.PointerEvent<SVGSVGElement>) => {
    const box = svgRef.current?.getBoundingClientRect();
    if (!box) return;
    const x = ((e.clientX - box.left) / box.width) * W;
    setPick(allDates.reduce((best, d) => (Math.abs(ax(d) - x) < Math.abs(ax(best) - x) ? d : best), allDates[0]));
  };
  const signed = (v: number) => (Math.abs(v) < 0.05 ? "0" : `${v < 0 ? "−" : "+"}${fmt(Math.abs(v))}`);

  const changeText = Math.abs(change) < 0.05
    ? `No change since ${fmtShort(first.d)}`
    : `${change < 0 ? "↓" : "↑"} ${fmt(Math.abs(change))}${isPct(sel) ? " pts" : ` ${unit(units)}`} since ${fmtShort(first.d)}`;

  return (
    <div style={{ background: bg, color: "#fff", borderRadius: 18, padding: 18, display: "flex", flexDirection: "column", gap: 16, transition: "background .2s" }}>
      <div role="radiogroup" aria-label="Metric" style={{ display: "grid", gridTemplateColumns: `repeat(${METRICS.length + 1}, minmax(0,1fr))`, gap: 6 }}>
        <button type="button" role="radio" aria-checked={showAll} disabled={!hasAll} onClick={() => select("all")}
          style={{ height: 46, borderRadius: 12, border: 0, padding: 0, cursor: hasAll ? "pointer" : "default", font: "inherit", fontSize: 16, fontWeight: 700, minWidth: 0,
            background: showAll ? "#fff" : "rgba(255,255,255,.14)", color: showAll ? ALL_COLOR : "#fff", opacity: hasAll ? 1 : 0.45 }}>All</button>
        {METRICS.map((m) => {
          const on = !showAll && m.key === sel.key, has = series[m.key].length > 0;
          return (
            <button key={m.key} type="button" role="radio" aria-checked={on} disabled={!has} onClick={() => select(m.key)}
              style={{ height: 46, borderRadius: 12, border: 0, padding: 0, cursor: has ? "pointer" : "default", font: "inherit", fontSize: 16, fontWeight: 700, minWidth: 0,
                background: on ? "#fff" : "rgba(255,255,255,.14)", color: on ? sel.color : "#fff", opacity: has ? 1 : 0.45 }}>{m.key === "fat" ? "Fat" : m.label}</button>
          );
        })}
      </div>

      {showAll ? (
        <>
          <div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0,1fr))", textAlign: "center" }}>
              {LINES.map((l) => (
                <div key={l.key}>
                  <p className="num" style={{ fontSize: 30, fontWeight: 800, color: "#fff", lineHeight: 1.2 }}>{signed(delta(l.key, allActive))}</p>
                  <p style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 6, fontSize: 16, color: "#fff" }}>
                    <span aria-hidden="true" style={{ width: 10, height: 10, borderRadius: "50%", background: l.color, flexShrink: 0 }} />{l.label}
                  </p>
                </div>
              ))}
            </div>
            <div role="radiogroup" aria-label="Show as" style={{ display: "grid", gridTemplateColumns: "repeat(3, 64px)", justifyContent: "center", margin: "16px auto 0", width: "fit-content", background: "rgba(255,255,255,.14)", borderRadius: 12, padding: 3 }}>
              {(["kg", "lb", "pct"] as const).map((v) => (
                <button key={v} type="button" role="radio" aria-checked={allUnit === v}
                  onClick={() => { setAllUnit(v); try { localStorage.setItem(ALL_UNIT_KEY, v); } catch { /* ignore */ } }}
                  style={{ height: 40, borderRadius: 10, border: 0, cursor: "pointer", font: "inherit", fontSize: 16, fontWeight: 700,
                    background: allUnit === v ? "#fff" : "transparent", color: allUnit === v ? ALL_COLOR : "#fff" }}>{v === "pct" ? "%" : v}</button>
              ))}
            </div>
            <p style={{ fontSize: 16, marginTop: 12, textAlign: "center", color: "rgba(255,255,255,.7)" }}>
              Change since {fmtShort(allDates[0])}{pick ? ` to ${fmtShort(allActive)}` : ""}
            </p>
          </div>
          <svg ref={svgRef} viewBox={`0 0 ${W} ${AH}`} width="100%" role="img"
            aria-label={`Change in weight, fat and muscle in ${allUnit === "pct" ? "percent" : allUnit}. Tap to see a date.`}
            onPointerDown={onPointerAll}
            onPointerMove={(e) => { if (e.buttons || e.pointerType === "mouse") onPointerAll(e); }}
            style={{ display: "block", touchAction: "pan-y", cursor: "crosshair" }}>
            <line x1={left} x2={W - left} y1={ay(0)} y2={ay(0)} stroke="rgba(255,255,255,.3)" strokeDasharray="2 5" />
            {pick ? <line x1={ax(allActive)} x2={ax(allActive)} y1={top} y2={aBottom} stroke="rgba(255,255,255,.35)" /> : null}
            {LINES.map((l) => (
              <g key={l.key}>
                <path d={smoothPath(allDates.map((d) => [ax(d), ay(delta(l.key, d))]))}
                  fill="none" stroke={l.color} strokeWidth={l.key === "weight" ? 2.5 : 4} strokeLinecap="round" />
                <circle cx={ax(allActive)} cy={ay(delta(l.key, allActive))} r={l.key === "weight" ? 4 : 6} fill={l.key === "weight" ? "#fff" : l.color} />
              </g>
            ))}
            {allMonths.map((m) => (
              <text key={m.d} x={Math.min(Math.max(ax(m.d), 16), W - 16)} y={AH - 4} textAnchor="middle" fontSize={15} fill="rgba(255,255,255,.65)" fontFamily="Inter Variable, Inter, sans-serif">{m.l}</text>
            ))}
          </svg>
        </>
      ) : (
      <>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
      <div style={{ minWidth: 0 }}>
        <p className="num" style={{ fontSize: 40, fontWeight: 800, color: "#fff", letterSpacing: "-0.02em", lineHeight: 1.1 }}>
          {fmt(val(sel, active))}<span style={{ fontSize: 18, fontWeight: 600, color: "rgba(255,255,255,.75)", marginLeft: isPct(sel) ? 2 : 6 }}>{suffix(sel)}</span>
        </p>
        {isPct(sel) && sel.key === "muscle" ? <p style={{ fontSize: 16, color: "rgba(255,255,255,.85)" }}>of your body weight</p> : null}
        <p style={{ fontSize: 16, fontWeight: 700, marginTop: 4, color: active.d === first.d ? "rgba(255,255,255,.75)" : goodColor(change, sel.goodDown) }}>
          {active.d === first.d ? fmtShort(active.d) : pick ? `${fmtShort(active.d)} · ${changeText}` : changeText}
        </p>
        {sel.key === "weight" && weightNote ? (
          <p style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 16, marginTop: 8, color: "#fff" }}>
            {weightNote.good != null ? <span aria-hidden="true" style={{ width: 12, height: 12, borderRadius: "50%", flexShrink: 0, background: weightNote.good ? GOOD : BAD }} /> : null}
            {weightNote.text}
          </p>
        ) : null}
      </div>
        {sel.toggle ? (
          <div role="radiogroup" aria-label="Show as" style={{ display: "flex", flexShrink: 0, background: "rgba(255,255,255,.14)", borderRadius: 12, padding: 3 }}>
            {(["kg", "pct"] as const).map((v) => {
              const on = modes[sel.key] === v;
              return (
                <button key={v} type="button" role="radio" aria-checked={on} onClick={() => setMode(sel.key, v)}
                  style={{ height: 40, minWidth: 48, padding: "0 12px", borderRadius: 10, border: 0, cursor: "pointer", font: "inherit", fontSize: 16, fontWeight: 700,
                    background: on ? "#fff" : "transparent", color: on ? sel.color : "#fff" }}>{v === "kg" ? unit(units) : "%"}</button>
              );
            })}
          </div>
        ) : null}
      </div>

      <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} width="100%" role="img"
        aria-label={`${sel.label} over time, ${isPct(sel) ? "% of body weight" : unit(units)}. Tap to see a date.`}
        onPointerDown={onPointer}
        onPointerMove={(e) => { if (e.buttons || e.pointerType === "mouse") onPointer(e); }}
        style={{ display: "block", touchAction: "pan-y", cursor: "crosshair" }}>
        {ticks.map((t, i) => (
          <g key={i}>
            <line x1={0} x2={right} y1={sy(t)} y2={sy(t)} stroke={i === 1 ? "rgba(255,255,255,.35)" : "rgba(255,255,255,.15)"} />
            <text x={W} y={sy(t) + 5} textAnchor="end" fontSize={15} fill="rgba(255,255,255,.75)" fontFamily="Inter Variable, Inter, sans-serif">{t}</text>
          </g>
        ))}
        {pick ? <line x1={sx(active.d)} x2={sx(active.d)} y1={top} y2={bottom} stroke="rgba(255,255,255,.5)" strokeDasharray="3 3" /> : null}
        {pts.length > 1 ? (
          <polyline points={pts.map((p) => `${sx(p.d).toFixed(1)},${sy(val(sel, p)).toFixed(1)}`).join(" ")}
            fill="none" stroke="#fff" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
        ) : null}
        {pts.map((p) => {
          const hit = p.d === active.d;
          return <circle key={p.d} cx={sx(p.d)} cy={sy(val(sel, p))} r={hit ? 6 : 3} fill={hit ? sel.color : "#fff"} stroke="#fff" strokeWidth={hit ? 3 : 0} />;
        })}
        {months.map((m) => (
          <text key={m.l} x={Math.min(Math.max(sx(m.d), 16), right - 12)} y={H - 2} textAnchor="middle" fontSize={15} fill="rgba(255,255,255,.75)" fontFamily="Inter Variable, Inter, sans-serif">{m.l}</text>
        ))}
      </svg>
      </>
      )}

      <div role="group" aria-label="Time range" style={{ display: "grid", gridTemplateColumns: `repeat(${RANGES.length}, minmax(0,1fr))`, gap: 6 }}>
        {RANGES.map((r) => {
          const on = range === r.k;
          return (
            <button key={r.k} type="button" aria-pressed={on} onClick={() => { setRange(r.k); setPick(null); }}
              style={{ height: 44, borderRadius: 12, cursor: "pointer", font: "inherit", fontSize: 16, fontWeight: 700,
                border: `2px solid ${on ? "#fff" : "rgba(255,255,255,.35)"}`, background: on ? "#fff" : "transparent", color: on ? bg : "#fff" }}>{r.l}</button>
          );
        })}
      </div>
    </div>
  );
}
