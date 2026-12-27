/** The small building blocks of the workout screen: rows, ticks and tags. */
import type { CSSProperties, ReactNode } from "react";
import { IconCheck, IconPlus } from "@/components/icons";
import type { CoachCall } from "./lift";

export const WARMUP_LABEL: Record<string, string> = { stairs: "Stairs", elliptical: "Elliptical", treadmill: "Treadmill", rower: "Rower", stretch: "Stretching" };

export const rowBtn: CSSProperties = { width: "100%", background: "none", borderLeft: 0, borderRight: 0, borderBottom: 0, textAlign: "left", cursor: "pointer" };

function Dot({ done, dashed }: { done: boolean; dashed?: boolean }) {
  return done ? (
    <span style={{ width: 26, height: 26, borderRadius: "50%", background: "var(--navy-fill)", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}><IconCheck size={14} /></span>
  ) : (
    <span style={{ width: 26, height: 26, borderRadius: "50%", border: `1.5px ${dashed ? "dashed" : "solid"} var(--check-line)`, flexShrink: 0 }} />
  );
}

export function Row({ done, dashed, name, sub, muted, tag, onClick }: { done: boolean; dashed?: boolean; name: string; sub?: string; muted?: boolean; tag?: ReactNode; onClick?: () => void }) {
  return (
    <button type="button" className="row" onClick={onClick} style={rowBtn}>
      <Dot done={done} dashed={dashed} />
      <div style={{ flexGrow: 1 }}>
        <p className="ln" style={{ color: muted ? "var(--muted)" : "var(--navy)" }}>{name}</p>
        {sub ? <p className="cap">{sub}</p> : null}
        {tag ? <div style={{ marginTop: 6 }}>{tag}</div> : null}
      </div>
    </button>
  );
}

export function AddedTag() {
  return <span className="tag blue" style={{ display: "inline-flex", alignItems: "center", gap: 4 }}><IconPlus size={14} />Added</span>;
}

/** Tags side by side, wrapping when there's no room. */
export function Tags({ items }: { items: ReactNode[] }) {
  const xs = items.filter(Boolean);
  return xs.length ? <span style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>{xs}</span> : undefined;
}

/** The Coach's call on an upcoming lift, as a visible tag with the bird. */
export function CoachTag({ call }: { call: CoachCall }) {
  return (
    <span className={`tag ${call.tone === "up" ? "jade" : "ember"}`} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/brand/coltasi-bird.svg" alt="" width={16} height={16} />Coach: {call.text}
    </span>
  );
}

/** Warm-up: tap the row to tick it off, tap Change to switch the machine or length at any point in the workout. */
export function WarmupRow({ warmup, min, done, onToggle, onChange }: { warmup: string | null; min: number; done: boolean; onToggle: () => void; onChange: () => void }) {
  return (
    <div className="row">
      <button type="button" onClick={onToggle} aria-label="Warm-up done" style={{ background: "none", border: 0, padding: 0, cursor: "pointer", display: "flex" }}>
        <Dot done={done} />
      </button>
      <button type="button" onClick={onToggle} style={{ flexGrow: 1, background: "none", border: 0, padding: 0, textAlign: "left", cursor: "pointer", font: "inherit", color: "inherit" }}>
        <p className="ln" style={{ color: done ? "var(--muted)" : "var(--navy)" }}>{warmup ? `Warm-up · ${WARMUP_LABEL[warmup] ?? warmup}` : "Warm-up"}</p>
        <p className="cap">{warmup ? `${min} min` : `${min} min · pick one`}</p>
      </button>
      <button type="button" onClick={onChange} className="pill">{warmup ? "Change" : "Choose"}</button>
    </div>
  );
}
