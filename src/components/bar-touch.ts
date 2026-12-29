import { useRef, type CSSProperties, type MouseEvent, type PointerEvent } from "react";

/**
 * Touch for bar charts. Fingers are wider than a day's bar, so the whole chart is one touch area: a tap picks the bar
 * under it (again to clear), a sideways slide runs through the bars, and an up-down swipe still scrolls the page
 * (the browser cancels the pointer). Spread `area` on the element holding the bars, which must sit edge to edge
 * (space them with padding, not a grid gap), and put `onKey` on each bar's button for the keyboard.
 */
export function useBarTouch(keys: string[], sel: string | null, pick: (key: string | null) => void) {
  const press = useRef<{ x: number; slid: boolean } | null>(null);
  const keyAt = (e: PointerEvent<HTMLElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const i = Math.floor(((e.clientX - box.left) / box.width) * keys.length);
    return keys[Math.min(keys.length - 1, Math.max(0, i))];
  };
  const toggle = (key: string) => pick(sel === key ? null : key);
  const area = {
    onPointerDown: (e: PointerEvent<HTMLElement>) => { if (e.isPrimary && e.button === 0) press.current = { x: e.clientX, slid: false }; },
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      const p = press.current;
      if (!p || !e.isPrimary || (!p.slid && Math.abs(e.clientX - p.x) < 8)) return;
      if (!p.slid) { p.slid = true; e.currentTarget.setPointerCapture(e.pointerId); }
      pick(keyAt(e));
    },
    onPointerUp: (e: PointerEvent<HTMLElement>) => {
      const p = press.current;
      if (!p || !e.isPrimary) return;
      press.current = null;
      if (p.slid) pick(keyAt(e)); else toggle(keyAt(e));
    },
    onPointerCancel: () => { press.current = null; },
  };
  /** Keyboard only: touch and mouse clicks (detail 1 or more) are already handled by `area`. */
  const onKey = (key: string) => (e: MouseEvent) => { if (e.detail === 0) toggle(key); };
  return { area, onKey };
}

export const barTouchStyle: CSSProperties = { touchAction: "pan-y", userSelect: "none", WebkitUserSelect: "none" };
