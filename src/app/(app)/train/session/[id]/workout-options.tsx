"use client";

import { useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { enqueue, flushFor } from "@/lib/offline/outbox";
import { Sheet } from "@/components/sheet";
import { cancelEdit, deleteEditedSession } from "../../actions";

type Choice = "restart" | "switch" | "discard" | "undo" | "delete";

const CHOICES: { key: Choice; title: string; sub: string; confirm: string; button: string }[] = [
  { key: "restart", title: "Start over", sub: "Clear every set and tick. Keeps today's lifts.", confirm: "Every logged set, skip and tick in this workout goes back to blank. The lifts stay.", button: "Clear and start over" },
  { key: "switch", title: "Do a different workout", sub: "Throw this one away and pick another.", confirm: "This workout and anything logged in it will be deleted. You'll pick a new one next.", button: "Delete and pick another" },
  { key: "discard", title: "Discard workout", sub: "Delete it. Nothing is saved.", confirm: "This workout and anything logged in it will be deleted.", button: "Delete workout" },
];

const EDIT_CHOICES: typeof CHOICES = [
  { key: "undo", title: "Cancel edits", sub: "Put the workout back the way it was.", confirm: "Everything you changed since tapping Edit is undone. The workout stays as it was saved.", button: "Cancel my edits" },
  { key: "delete", title: "Delete workout", sub: "Remove it from History.", confirm: "This finished workout and every set logged in it will be deleted.", button: "Delete workout" },
];

/** In-progress only: start over, swap to another workout, or throw it away. Each asks once before doing anything. */
export function WorkoutOptions({ sessionId, editing = false, label = "Options" }: { sessionId: string; editing?: boolean; label?: string }) {
  const list = editing ? EDIT_CHOICES : CHOICES;
  const [open, setOpen] = useState(false);
  const [pick, setPick] = useState<Choice | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const path = usePathname();
  const [waiting, setWaiting] = useState(false);
  const close = () => { setOpen(false); setPick(null); setWaiting(false); };
  const chosen = list.find((c) => c.key === pick);

  /** Deletes on the phone, waits for the server, then reloads: without that, Train keeps showing the old workout. */
  async function discard(to: string) {
    await enqueue({ a: "discard", sessionId });
    const sent = await flushFor(sessionId);
    // No signal and already on Train: the screen can't reload yet, so say the delete is saved.
    if (!sent && path === to) { setWaiting(true); return; }
    start(() => {
      if (path !== to) router.push(to);
      if (sent) router.refresh();
      close();
    });
  }

  function go(c: Choice) {
    start(async () => {
      // In-progress choices work with no signal: saved on the phone, sent when there's signal.
      if (c === "restart") { await enqueue({ a: "restart", sessionId }); window.location.reload(); }
      else if (c === "switch") await discard("/train/choose");
      else if (c === "undo") await cancelEdit(sessionId);
      else if (c === "delete") await deleteEditedSession(sessionId);
      else await discard("/train");
    });
  }

  return (
    <>
      <button type="button" className="btn2" onClick={() => setOpen(true)} style={{ marginTop: label === "Options" ? 6 : 0 }}>{label}</button>
      {open ? (
        <Sheet title={chosen ? chosen.title : editing ? "Editing options" : "Workout options"} onClose={close}>
          {waiting ? (
            <>
              <p style={{ fontSize: 16, lineHeight: 1.45 }}>Deleted on this phone. Train will catch up when you have signal.</p>
              <button type="button" className="ghost" onClick={close}>Close</button>
            </>
          ) : chosen ? (
            <>
              <p style={{ fontSize: 16, lineHeight: 1.45 }}>{chosen.confirm}</p>
              <button type="button" className="btn" disabled={pending} onClick={() => go(chosen.key)}
                style={{ background: chosen.key === "restart" || chosen.key === "undo" ? "var(--navy-fill)" : "var(--crimson)" }}>{pending ? "Working…" : chosen.button}</button>
              <button type="button" className="ghost" disabled={pending} onClick={() => setPick(null)}>Back</button>
            </>
          ) : (
            <div className="card" style={{ padding: "0 16px" }}>
              <div className="list">
                {list.map((c, i) => (
                  <button key={c.key} type="button" className="li" onClick={() => setPick(c.key)}
                    style={{ width: "100%", background: "none", border: 0, borderBottom: i < list.length - 1 ? "1px solid var(--line-strong)" : 0, textAlign: "left", cursor: "pointer", font: "inherit" }}>
                    <span>
                      <span className="t" style={{ display: "block", color: c.key === "restart" || c.key === "undo" ? "var(--navy)" : "var(--bad-text)" }}>{c.title}</span>
                      <span className="s" style={{ display: "block" }}>{c.sub}</span>
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </Sheet>
      ) : null}
    </>
  );
}
