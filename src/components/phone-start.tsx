"use client";

import { useState, useTransition, type CSSProperties, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { startOnPhone } from "@/lib/offline/kit";
import { getState, openSnapshot } from "@/lib/offline/outbox";

/** A workout open on this phone counts as open if it has changes still to send, or (with no signal) was used in the last 6 hours. */
const OPEN_WINDOW_MS = 6 * 60 * 60 * 1000;

/**
 * A Start form that starts the workout on the phone first, so it starts instantly and works with
 * no signal. Reads the same fields the server action does. If this phone has no start kit yet,
 * it falls back to the server action (needs signal).
 */
export function PhoneStartForm({ action, children, style }: {
  action: (fd: FormData) => Promise<void>;
  children: ReactNode;
  style?: CSSProperties;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [note, setNote] = useState<string | null>(null);

  function submit(fd: FormData) {
    setNote(null);
    start(async () => {
      // Only one workout open at a time, the same rule the server has.
      const open = await openSnapshot().catch(() => null);
      if (open) {
        const sid = open.props.session.id;
        const unsent = getState().items.some((q) => "sessionId" in q.op && q.op.sessionId === sid);
        if (unsent || (navigator.onLine === false && Date.now() - open.savedAt < OPEN_WINDOW_MS)) {
          router.push(`/train/live?id=${sid}`);
          return;
        }
      }
      const v = (k: string) => { const x = String(fd.get(k) ?? "").trim(); return x || null; };
      const id = await startOnPhone({
        dayId: v("day_id"),
        quick: fd.get("quick") === "1",
        warmup: v("warmup"),
        warmupMin: Number(fd.get("warmup_min")) || undefined,
        finisherOn: !!v("finisher"),
        stretch: fd.get("stretch") === "on",
        cooldown: fd.get("cooldown") === "on",
        date: v("date"),
      }).catch(() => null);
      if (id) { router.push(`/train/live?id=${id}`); return; }
      if (navigator.onLine === false) { setNote("No signal, and this phone hasn't saved your workouts yet. Open Train once with signal and it will."); return; }
      await action(fd);
    });
  }

  return (
    <form style={style} onSubmit={(e) => { e.preventDefault(); submit(new FormData(e.currentTarget)); }}>
      <fieldset disabled={pending} style={{ border: 0, padding: 0, margin: 0, minWidth: 0, display: "contents" }}>{children}</fieldset>
      {note ? <p style={{ margin: 0, fontSize: 16, fontWeight: 600, color: "var(--ember-text)" }}>{note}</p> : null}
    </form>
  );
}
