"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { IconSend } from "@/components/icons";
import { Sheet } from "@/components/sheet";
import { CoachMark } from "@/components/ui";
import { ask } from "./actions";
import { writeDates } from "@/lib/dates";

/** The bird button at the bottom right: tap it to chat with the Coach. */
export function AskBox() {
  const [open, setOpen] = useState(false);
  // Held here, not in the sheet, so the last answer is still there after closing and reopening.
  const [state, action, pending] = useActionState(ask, null);
  const answerRef = useRef<HTMLDivElement>(null);

  useEffect(() => { if (open && (pending || state)) answerRef.current?.scrollIntoView({ block: "nearest" }); }, [open, pending, state]);

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label="Ask Coach" aria-haspopup="dialog"
        style={{ position: "fixed", right: "max(16px, calc(50% - 224px))", bottom: "calc(92px + env(safe-area-inset-bottom))", width: 62, height: 62, borderRadius: "50%", background: "var(--bg)", border: "3px solid var(--rust)", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", zIndex: 20 }}>
        <CoachMark size={38} />
      </button>
      {open ? (
        <Sheet title="Coach" onClose={() => setOpen(false)}>
          {pending || state ? (
            <div ref={answerRef} className="card" style={{ padding: 16 }}>
              <p className="cap" style={{ fontWeight: 600 }}>{pending ? "Thinking it through…" : `You asked: ${state?.q}`}</p>
              {state && !pending ? (
                <div style={{ display: "flex", gap: 10, marginTop: 10 }}>
                  <CoachMark size={22} />
                  <p style={{ fontSize: 16, lineHeight: 1.5, whiteSpace: "pre-line" }}>{writeDates(state.a)}</p>
                </div>
              ) : null}
            </div>
          ) : null}
          <form action={action} style={{ display: "flex", gap: 8 }}>
            <label style={{ flexGrow: 1 }}>
              <span className="sr-only">Ask Coach</span>
              <input name="q" className="fld" placeholder="Ask Coach anything…" autoComplete="off" />
            </label>
            <button type="submit" aria-label="Send" disabled={pending}
              style={{ width: 48, height: 48, borderRadius: 14, border: 0, background: "var(--rust)", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", flexShrink: 0 }}>
              <IconSend />
            </button>
          </form>
        </Sheet>
      ) : null}
    </>
  );
}
