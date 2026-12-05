"use client";

import { useRef, useState, type ReactNode } from "react";

/**
 * Hold a row for a moment, then drag it up or down to reorder. A plain tap still opens the row.
 * Calls onDrop with the new order once you let go.
 */
export function DragList({ items, onDrop }: { items: { id: string; node: ReactNode }[]; onDrop: (order: string[], movedId: string) => void }) {
  const [order, setOrder] = useState<string[] | null>(null);
  const [drag, setDrag] = useState<{ id: string; dy: number } | null>(null);
  const hold = useRef<ReturnType<typeof setTimeout> | null>(null);
  const start = useRef<{ y: number; id: string; rowH: number } | null>(null);
  const dragged = useRef(false);
  const ids = order ?? items.map((i) => i.id);
  const byId = new Map(items.map((i) => [i.id, i.node]));
  // Keep any new or removed items in step with the server's list.
  const shown = [...ids.filter((id) => byId.has(id)), ...items.map((i) => i.id).filter((id) => !ids.includes(id))];

  const down = (e: React.PointerEvent<HTMLDivElement>, id: string) => {
    const el = e.currentTarget; const pid = e.pointerId; const y = e.clientY; const rowH = el.getBoundingClientRect().height;
    dragged.current = false;
    if (hold.current) clearTimeout(hold.current);
    hold.current = setTimeout(() => {
      try { el.setPointerCapture(pid); } catch {}
      start.current = { y, id, rowH };
      dragged.current = true;
      if (navigator.vibrate) navigator.vibrate(15);
      setDrag({ id, dy: 0 });
    }, 300);
  };
  const move = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drag || !start.current) {
      if (hold.current && start.current === null) { /* still holding: a scroll cancels the hold below */ }
      return;
    }
    e.preventDefault();
    const s = start.current;
    let dy = e.clientY - s.y;
    const list = [...shown];
    let i = list.indexOf(s.id);
    if (dy > s.rowH / 2 && i < list.length - 1) { [list[i], list[i + 1]] = [list[i + 1], list[i]]; i++; s.y += s.rowH; dy -= s.rowH; }
    else if (dy < -s.rowH / 2 && i > 0) { [list[i], list[i - 1]] = [list[i - 1], list[i]]; i--; s.y -= s.rowH; dy += s.rowH; }
    setOrder(list);
    setDrag({ id: s.id, dy });
  };
  const up = () => {
    if (hold.current) clearTimeout(hold.current);
    if (drag && start.current) {
      const moved = start.current.id;
      start.current = null;
      setDrag(null);
      onDrop(shown, moved);
    }
  };
  const cancelHold = () => { if (!drag && hold.current) clearTimeout(hold.current); };

  return (
    <div style={{ display: "flex", flexDirection: "column" }}>
      {shown.map((id) => {
        const on = drag?.id === id;
        return (
          <div key={id}
            onPointerDown={(e) => down(e, id)} onPointerMove={(e) => (drag ? move(e) : Math.abs(e.movementY) > 3 && cancelHold())}
            onPointerUp={up} onPointerCancel={up} onContextMenu={(e) => e.preventDefault()}
            onClickCapture={(e) => { if (dragged.current) { e.preventDefault(); e.stopPropagation(); dragged.current = false; } }}
            style={{
              position: "relative", touchAction: drag ? "none" : "pan-y", userSelect: "none", WebkitUserSelect: "none",
              transform: on ? `translateY(${drag!.dy}px) scale(1.02)` : "none", zIndex: on ? 5 : 0,
              background: on ? "var(--surface)" : undefined, boxShadow: on ? "0 10px 24px rgba(14,36,71,.18)" : "none",
              borderRadius: on ? 12 : 0, outline: on ? "1.5px solid var(--navy)" : "none", transition: on ? "none" : "transform .12s",
            }}>
            {byId.get(id)}
          </div>
        );
      })}
    </div>
  );
}
