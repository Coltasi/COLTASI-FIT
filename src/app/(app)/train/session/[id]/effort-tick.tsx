/** The set tick that also rates effort. */
import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { IconCheck, IconFlame, IconSmile, IconX } from "@/components/icons";
import type { SetEffort } from "@/lib/set-effort";
import type { SSet } from "./lift";

/** Tap order is deliberate: Done, Hard, Failed, Easy, then back to Done. */
export const NEXT_EFFORT: Record<SetEffort | "none", SetEffort | null> = { none: "hard", hard: "failed", failed: "easy", easy: null };
export const EFFORT_LOOK: Record<SetEffort, { style: CSSProperties; word: string; icon: ReactNode }> = {
  hard: { style: { background: "#D96B29", borderColor: "#D96B29", color: "#fff" }, word: "#D96B29", icon: <IconFlame size={20} /> },
  failed: { style: { background: "#B0401D", borderColor: "#B0401D", color: "#fff" }, word: "#B0401D", icon: <IconX size={18} /> },
  easy: { style: { background: "var(--surface)", borderColor: "var(--check-line)", color: "var(--muted)" }, word: "var(--muted)", icon: <IconSmile size={20} /> },
};
const LONG_PRESS_MS = 500;

/** Small blue cloud on a set's tick: this set is saved on the phone and not on the server yet. */
export function QueuedBadge() {
  return (
    <span aria-hidden="true" style={{
      position: "absolute", right: -7, top: -7, width: 24, height: 24, borderRadius: 12, background: "var(--kingfisher)", border: "2px solid var(--surface)",
      display: "flex", alignItems: "center", justifyContent: "center", color: "#fff", pointerEvents: "none",
    }}>
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M7 18a4.6 4.4 0 0 1 0-9 5 4.5 0 0 1 11 2h1a3.5 3.5 0 0 1 0 7h-1" /><path d="M9 15l3-3 3 3" /><path d="M12 12v9" /></svg>
    </span>
  );
}

/** Tap cycles the rating, a long press un-ticks. */
export function EffortTick({ set: s, queued, onTap, onUntick, onPress }: { set: SSet; queued?: boolean; onTap: () => void; onUntick: () => void; onPress: () => void }) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const from = useRef({ x: 0, y: 0 });
  const held = useRef(false);
  const stop = () => { if (timer.current) clearTimeout(timer.current); timer.current = null; };
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const look = s.done && s.effort ? EFFORT_LOOK[s.effort] : null;
  const next = s.done ? NEXT_EFFORT[s.effort ?? "none"] : null;
  const label = (!s.done ? `Set ${s.set_no} not done. Tap for done`
    : `Set ${s.set_no} ${s.effort ?? "done"}. Tap ${next ? `for ${next}` : "to clear the rating"}, hold to untick`) + (queued ? ". Waiting to sync" : "");
  return (
    <button type="button" className={`chk${s.done ? " on" : ""}`} aria-label={label}
      style={{ ...look?.style, position: "relative", touchAction: "manipulation", userSelect: "none", WebkitUserSelect: "none", WebkitTouchCallout: "none" }}
      onPointerDown={(e) => {
        stop();
        held.current = false;
        if (!e.isPrimary || e.button !== 0) return;
        onPress();
        if (!s.done) return;
        from.current = { x: e.clientX, y: e.clientY };
        timer.current = setTimeout(() => { timer.current = null; held.current = true; onUntick(); }, LONG_PRESS_MS);
      }}
      onPointerMove={(e) => { if (Math.hypot(e.clientX - from.current.x, e.clientY - from.current.y) > 10) stop(); }}
      onPointerUp={stop} onPointerCancel={stop} onPointerLeave={stop}
      onContextMenu={(e) => e.preventDefault()}
      onClick={(e) => {
        // The click that ends a long press isn't a tap (keyboard clicks have detail 0).
        if (held.current && e.detail !== 0) { held.current = false; return; }
        onTap();
      }}>
      {look ? look.icon : s.done ? <IconCheck size={18} /> : null}
      {queued ? <QueuedBadge /> : null}
    </button>
  );
}
