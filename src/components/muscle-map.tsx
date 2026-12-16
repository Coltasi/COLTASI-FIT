"use client";

import { useId, useMemo, useState } from "react";
import { ART, VIEWBOX, type ArtItem } from "@/lib/muscle-art";
import { AREAS, AREA_OF, TAGS, isDeep, isTracked, missed, nameOf, shadeOf, tally, type LiftSets, type Tagged } from "@/lib/muscle-map";

/** Light to dark. Same hexes in light and dark mode so the map reads the same either way. */
const RAMP = ["#f2c7a5", "#e8935a", "#d0612f", "#963a1c"];
const MISSED_FILL = "#c9dde6";

const r1 = (n: number) => String(Math.round(n * 2) / 2);

/**
 * Front and back body with each muscle region shaded by the sets it gets. Tap a region, a bar or a chip
 * to see which lifts hit it. "session" shades relative to the busiest region; "week" uses fixed set bands
 * and marks tracked regions with no work in blue.
 */
export function MuscleMap({ lifts, mode = "session" }: { lifts: LiftSets[]; mode?: "session" | "week" }) {
  const uid = useId().replace(/:/g, "");
  const week = mode === "week";
  const [sel, setSel] = useState<Tagged | null>(null);
  const [showMissed, setShowMissed] = useState(week);
  const { score, unmapped } = useMemo(() => tally(lifts), [lifts]);
  const max = Math.max(1, ...Object.values(score));
  const level = (v: number) => (week ? (v >= 18 ? 3 : v >= 12 ? 2 : v >= 6 ? 1 : 0) : shadeOf(v, max));
  const fillOf = (k: string | null) => {
    if (!k) return undefined;
    const v = score[k as Tagged] ?? 0;
    return v ? RAMP[level(v)] : week && isTracked(k) ? MISSED_FILL : undefined;
  };

  const hit = (Object.keys(score) as Tagged[]).sort((a, b) => (score[b] ?? 0) - (score[a] ?? 0));
  const notHit = missed(score);
  const low = week ? hit.filter((k) => isTracked(k) && (score[k] ?? 0) < 6) : [];
  const pick = (k: Tagged) => setSel((s) => (s === k ? null : k));

  const draw = (view: "front" | "back") => {
    const items = ART.filter((a) => a.view === view);
    const ordered = [...items.filter((a) => a.key !== sel), ...items.filter((a) => a.key === sel)];
    return ordered.map((a: ArtItem, i) => {
      const k = a.key;
      const path = (
        <path
          key={i} d={a.d} className={`mm-r${k ? " hit" : " base"}${k && k === sel ? " sel" : ""}`}
          style={fillOf(k) ? { fill: fillOf(k) } : undefined}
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

  const detail = sel ? lifts.filter((l) => { const t = TAGS[l.name]; return t && (t.p.includes(sel) || t.s.includes(sel)); }) : [];
  const byArea = (keys: Tagged[]) => AREAS.map((a) => ({ area: a, keys: keys.filter((k) => AREA_OF[k] === a) })).filter((g) => g.keys.length);

  return (
    <div className="mm">
      <style>{`
        .mm-r{fill:var(--line-strong);stroke:var(--surface);stroke-width:.14;stroke-linejoin:round;transition:fill .3s ease}
        .mm-r.base{fill:var(--check-line)}
        .mm-r.hit{cursor:pointer}
        .mm-r.sel{stroke:var(--navy);stroke-width:.3}
        .mm-bar{display:grid;grid-template-columns:150px 1fr 30px;align-items:center;gap:10px;width:100%;background:none;border:0;padding:5px 0;text-align:left;font:inherit;color:inherit;cursor:pointer}
        .mm-chip{font:inherit;font-size:13px;font-weight:600;padding:5px 11px;border-radius:99px;border:1.5px dashed var(--kingfisher);background:transparent;color:var(--navy);cursor:pointer}
        .mm-chip[aria-pressed=true]{background:var(--tint-blue)}
        .mm-area{font-size:12px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:var(--muted);margin:14px 0 2px}
        .mm-toggle{font:inherit;font-size:15px;font-weight:600;color:var(--navy);background:none;border:0;padding:0;cursor:pointer;display:flex;align-items:center;gap:6px}
        @media (prefers-reduced-motion:reduce){.mm-r{transition:none}}
      `}</style>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr" }}>
        {(["front", "back"] as const).map((v) => (
          <figure key={v} style={{ margin: 0, textAlign: "center" }}>
            <svg viewBox={VIEWBOX[v]} role="img" aria-label={`${v === "front" ? "Front" : "Back"} of the body, muscles shaded by sets`} style={{ width: "100%", height: "auto", display: "block" }}>{draw(v)}</svg>
            <figcaption className="cap" style={{ fontSize: 12, letterSpacing: "0.08em", textTransform: "uppercase" }}>{v === "front" ? "Front" : "Back"}</figcaption>
          </figure>
        ))}
      </div>

      <div className="cap" style={{ display: "flex", alignItems: "center", justifyContent: "center", flexWrap: "wrap", gap: "6px 10px", fontSize: 12, marginTop: 8 }}>
        <span>{week ? "1-5 sets" : "Fewer sets"}</span>
        <span style={{ display: "flex", borderRadius: 4, overflow: "hidden" }}>
          {RAMP.map((c) => <i key={c} style={{ display: "block", width: 22, height: 8, background: c }} />)}
        </span>
        <span>{week ? "18+ sets" : "More sets"}</span>
        {week ? <span><i style={{ display: "inline-block", width: 10, height: 10, borderRadius: 3, background: MISSED_FILL, marginRight: 5, verticalAlign: -1 }} />Missed</span> : null}
      </div>

      <div aria-live="polite">
        {sel ? (
          <div style={{ background: "var(--navy-fill)", color: "var(--on-navy)", borderRadius: 14, padding: "14px 16px", marginTop: 14 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12 }}>
              <p className="ln" style={{ color: "var(--on-navy)" }}>{nameOf(sel)}</p>
              <p style={{ fontSize: 14, color: "var(--on-navy-muted)", whiteSpace: "nowrap" }}>{score[sel] ? `${r1(score[sel] ?? 0)} sets` : "0 sets"}</p>
            </div>
            {score[sel] ? (
              <ul style={{ listStyle: "none", padding: 0, margin: "10px 0 0", display: "grid", gap: 6 }}>
                {detail.map((l, i) => (
                  <li key={i} style={{ display: "flex", justifyContent: "space-between", gap: 12, fontSize: 14 }}>
                    <b style={{ fontWeight: 600 }}>{l.name}</b>
                    <span style={{ color: "var(--on-navy-muted)", whiteSpace: "nowrap" }}>{TAGS[l.name].p.includes(sel) ? "Primary" : "Secondary"}, {r1(l.sets)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p style={{ fontSize: 14, color: "var(--on-navy-muted)", marginTop: 4 }}>{week ? "Nothing hits this." : "Nothing in this workout hits this."}</p>
            )}
          </div>
        ) : (
          <p className="cap" style={{ fontSize: 13, textAlign: "center", marginTop: 12 }}>Tap a muscle to see the lifts behind it.</p>
        )}
      </div>

      <p className="lab" style={{ marginTop: 22 }}>{week ? "Weekly sets per muscle" : "Muscles worked"}</p>
      {byArea(hit).map(({ area, keys }) => (
        <div key={area}>
          <p className="mm-area">{area}</p>
          {keys.map((k) => (
            <button key={k} type="button" className="mm-bar" aria-pressed={k === sel} onClick={() => pick(k)}>
              <span style={{ fontSize: 14, fontWeight: 600, lineHeight: 1.2, color: k === sel ? "var(--rust)" : undefined }}>
                {nameOf(k)}{isDeep(k) ? <span className="cap" style={{ fontSize: 12, fontWeight: 400 }}> · deep</span> : null}
              </span>
              <span style={{ height: 8, borderRadius: 99, background: "var(--track)", overflow: "hidden" }}>
                <span style={{ display: "block", height: "100%", borderRadius: 99, width: `${Math.round(((score[k] ?? 0) / max) * 100)}%`, background: RAMP[level(score[k] ?? 0)] }} />
              </span>
              <span className="cap" style={{ fontSize: 13, textAlign: "right" }}>{r1(score[k] ?? 0)}</span>
            </button>
          ))}
        </div>
      ))}

      <div style={{ marginTop: 24 }}>
        <button type="button" className="mm-toggle" aria-expanded={showMissed} onClick={() => setShowMissed((v) => !v)}>
          <span className="lab" style={{ color: "var(--navy)" }}>{week ? "Missed all week" : "Not hit"} ({notHit.length})</span>
          <span aria-hidden style={{ fontSize: 13, transform: showMissed ? "rotate(180deg)" : undefined }}>▾</span>
        </button>
        {showMissed ? byArea(notHit).map(({ area, keys }) => (
          <div key={area}>
            <p className="mm-area" style={{ marginTop: 12 }}>{area}</p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
              {keys.map((k) => <button key={k} type="button" className="mm-chip" aria-pressed={k === sel} onClick={() => pick(k)}>{nameOf(k)}</button>)}
            </div>
          </div>
        )) : null}
        {!notHit.length ? <p className="cap" style={{ marginTop: 6 }}>Nothing missed.</p> : null}
      </div>

      {low.length ? (
        <p className="cap" style={{ fontSize: 13, marginTop: 16, lineHeight: 1.45 }}>
          Under 6 sets: {low.map((k) => `${nameOf(k)} (${r1(score[k] ?? 0)})`).join(", ")}.
        </p>
      ) : null}
      <p className="cap" style={{ fontSize: 12, marginTop: 12, lineHeight: 1.45 }}>
        Deep muscles count in the list but can&apos;t be drawn.{unmapped.length ? ` Not mapped yet: ${unmapped.join(", ")}.` : ""}
      </p>
    </div>
  );
}
