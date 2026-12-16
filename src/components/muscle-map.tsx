"use client";

import { useId, useMemo, useState } from "react";
import { ART, VIEWBOX, type ArtItem } from "@/lib/muscle-art";
import { TAGS, isDeep, missed, nameOf, shadeOf, tally, type LiftSets, type Tagged } from "@/lib/muscle-map";

/** Light to dark. Same hexes in light and dark mode so the map reads the same either way. */
const RAMP = ["#f2c7a5", "#e8935a", "#d0612f", "#963a1c"];
const MISSED_FILL = "#c9dde6";

const r1 = (n: number) => String(Math.round(n * 2) / 2);

/**
 * Front and back body with each muscle region shaded by the sets it gets. Tap a region, a bar or a chip
 * to see which lifts hit it. "session" shades relative to the busiest region; "week" uses fixed set bands
 * and marks regions with no work in blue.
 */
export function MuscleMap({ lifts, mode = "session" }: { lifts: LiftSets[]; mode?: "session" | "week" }) {
  const uid = useId().replace(/:/g, "");
  const [sel, setSel] = useState<Tagged | null>(null);
  const { score, unmapped } = useMemo(() => tally(lifts), [lifts]);
  const week = mode === "week";
  const max = Math.max(1, ...Object.values(score));
  const level = (v: number) => (week ? (v >= 18 ? 3 : v >= 12 ? 2 : v >= 6 ? 1 : 0) : shadeOf(v, max));
  const fillOf = (k: string | null) => {
    if (!k) return undefined;
    const v = score[k as Tagged] ?? 0;
    return v ? RAMP[level(v)] : week ? MISSED_FILL : undefined;
  };

  const ranked = (Object.keys(score) as Tagged[]).sort((a, b) => (score[b] ?? 0) - (score[a] ?? 0));
  const notHit = missed(score);
  const low = week ? ranked.filter((k) => (score[k] ?? 0) < 6) : [];
  const pick = (k: Tagged) => setSel((s) => (s === k ? null : k));

  const draw = (view: "front" | "back") => {
    const items = ART.filter((a) => a.view === view);
    const ordered = [...items.filter((a) => a.key !== sel), ...items.filter((a) => a.key === sel)];
    return ordered.map((a: ArtItem, i) => {
      const k = a.key;
      const cls = `mm-r${k ? " hit" : " base"}${k && k === sel ? " sel" : ""}`;
      const path = (
        <path
          key={i} d={a.d} className={cls} style={fillOf(k) ? { fill: fillOf(k) } : undefined}
          onClick={k ? () => pick(k as Tagged) : undefined}
        />
      );
      if (!a.clip) return path;
      const id = `${uid}-${view}-${i}`;
      return (
        <g key={i}>
          <clipPath id={id}><polygon points={a.clip} /></clipPath>
          <g clipPath={`url(#${id})`}>{path}</g>
        </g>
      );
    });
  };

  const detail = sel ? lifts.filter((l) => {
    const t = TAGS[l.name]; return t && (t.p.includes(sel) || t.s.includes(sel));
  }) : [];

  return (
    <div className="mm">
      <style>{`
        .mm-r{fill:var(--line-strong);stroke:var(--surface);stroke-width:.14;stroke-linejoin:round;transition:fill .3s ease}
        .mm-r.base{fill:var(--check-line)}
        .mm-r.hit{cursor:pointer}
        .mm-r.sel{stroke:var(--navy);stroke-width:.3}
        .mm-bar{display:grid;grid-template-columns:128px 1fr 32px;align-items:center;gap:10px;width:100%;background:none;border:0;padding:6px 0;text-align:left;font:inherit;color:inherit;cursor:pointer}
        .mm-chip{font:inherit;font-size:13px;font-weight:600;padding:6px 11px;border-radius:99px;border:1.5px dashed var(--kingfisher);background:transparent;color:var(--navy);cursor:pointer}
        @media (prefers-reduced-motion:reduce){.mm-r{transition:none}}
      `}</style>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 0 }}>
        <figure style={{ margin: 0, textAlign: "center" }}>
          <svg viewBox={VIEWBOX.front} role="img" aria-label="Front of the body, muscles shaded by sets" style={{ width: "100%", height: "auto", display: "block" }}>{draw("front")}</svg>
          <figcaption className="cap" style={{ fontSize: 12, letterSpacing: "0.08em", textTransform: "uppercase" }}>Front</figcaption>
        </figure>
        <figure style={{ margin: 0, textAlign: "center" }}>
          <svg viewBox={VIEWBOX.back} role="img" aria-label="Back of the body, muscles shaded by sets" style={{ width: "100%", height: "auto", display: "block" }}>{draw("back")}</svg>
          <figcaption className="cap" style={{ fontSize: 12, letterSpacing: "0.08em", textTransform: "uppercase" }}>Back</figcaption>
        </figure>
      </div>

      <div className="cap" style={{ display: "flex", alignItems: "center", justifyContent: "center", flexWrap: "wrap", gap: "6px 10px", fontSize: 12, marginTop: 8 }}>
        <span>{week ? "1-5 sets" : "Fewer sets"}</span>
        <span style={{ display: "flex", borderRadius: 4, overflow: "hidden" }}>
          {RAMP.map((c) => <i key={c} style={{ display: "block", width: 22, height: 8, background: c }} />)}
        </span>
        <span>{week ? "18+ sets" : "More sets"}</span>
        {week ? <span><i style={{ display: "inline-block", width: 10, height: 10, borderRadius: 3, background: MISSED_FILL, marginRight: 5, verticalAlign: -1 }} />Missed</span> : null}
      </div>

      <div style={{ background: "var(--navy-fill)", color: "var(--on-navy)", borderRadius: 14, padding: "14px 16px", marginTop: 14, minHeight: 78 }} aria-live="polite">
        {!sel ? (
          <>
            <p className="ln" style={{ color: "var(--on-navy)" }}>Tap a muscle</p>
            <p className="cap" style={{ color: "var(--on-navy-muted)", marginTop: 2, fontSize: 14 }}>Tap the body, a bar or a dashed chip to see which lifts hit it.</p>
          </>
        ) : !score[sel] ? (
          <>
            <p className="ln" style={{ color: "var(--on-navy)" }}>{nameOf(sel)}</p>
            <p className="cap" style={{ color: "var(--on-navy-muted)", marginTop: 2, fontSize: 14 }}>{week ? "Nothing hits this." : "Nothing in this workout hits this."}</p>
          </>
        ) : (
          <>
            <p className="ln" style={{ color: "var(--on-navy)" }}>{nameOf(sel)}</p>
            <p className="cap" style={{ color: "var(--on-navy-muted)", marginTop: 2, fontSize: 14 }}>{r1(score[sel] ?? 0)} effective sets. Secondary work counts as half.</p>
            <ul style={{ listStyle: "none", padding: 0, margin: "10px 0 0", display: "grid", gap: 6 }}>
              {detail.map((l, i) => (
                <li key={i} style={{ display: "flex", justifyContent: "space-between", gap: 12, fontSize: 14 }}>
                  <b style={{ fontWeight: 600 }}>{l.name}</b>
                  <span style={{ color: "var(--on-navy-muted)", whiteSpace: "nowrap" }}>{TAGS[l.name].p.includes(sel) ? "Primary" : "Secondary"}, {r1(l.sets)}</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      <p className="lab" style={{ marginTop: 22 }}>{week ? "Weekly sets per muscle" : "Muscles worked"}</p>
      <div style={{ marginTop: 6 }}>
        {ranked.map((k) => (
          <button key={k} type="button" className="mm-bar" aria-pressed={k === sel} onClick={() => pick(k)}>
            <span style={{ fontSize: 14, fontWeight: 600, lineHeight: 1.2, color: k === sel ? "var(--rust)" : undefined }}>{nameOf(k)}{isDeep(k) ? " (deep)" : ""}</span>
            <span style={{ height: 8, borderRadius: 99, background: "var(--track)", overflow: "hidden" }}>
              <span style={{ display: "block", height: "100%", borderRadius: 99, width: `${Math.round(((score[k] ?? 0) / max) * 100)}%`, background: RAMP[level(score[k] ?? 0)] }} />
            </span>
            <span className="cap" style={{ fontSize: 13, textAlign: "right" }}>{r1(score[k] ?? 0)}</span>
          </button>
        ))}
      </div>

      <p className="lab" style={{ marginTop: 22 }}>{week ? "Missed all week" : "Not hit"}</p>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
        {notHit.length ? notHit.map((k) => (
          <button key={k} type="button" className="mm-chip" aria-pressed={k === sel} onClick={() => pick(k)}>{nameOf(k)}</button>
        )) : <p className="cap">Nothing missed.</p>}
      </div>

      <p className="cap" style={{ fontSize: 13, marginTop: 12, lineHeight: 1.45 }}>
        {low.length ? `Under 6 sets: ${low.map((k) => `${nameOf(k)} (${r1(score[k] ?? 0)})`).join(", ")}. ` : ""}
        Deep muscles like the brachialis and triceps medial head sit under other muscles, so they show in the list but not on the body.
        {unmapped.length ? ` Not mapped yet: ${unmapped.join(", ")}.` : ""}
      </p>
    </div>
  );
}

