"use client";

import type { CSSProperties, ReactNode } from "react";
import { useSave } from "@/lib/offline/use-save";
import { phoneToday } from "@/lib/offline/me";

/** Stop or restart something in the stack. */
export function StopButton({ itemId, restart = false, className, style, children, onDone }: {
  itemId: string; restart?: boolean; className: string; style?: CSSProperties; children: ReactNode; onDone?: () => void;
}) {
  const { save, pending, error } = useSave(onDone);
  return (
    <>
      <button type="button" className={className} style={style} disabled={pending}
        onClick={() => void save({ a: "stackStop", itemId, restart, day: phoneToday() }, "/mind/stack", "/log/live?view=stack")}>{children}</button>
      {error ? <p className="err">{error}</p> : null}
    </>
  );
}
