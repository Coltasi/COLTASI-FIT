"use client";

import { useState, type TransitionStartFunction } from "react";
import { useRouter } from "next/navigation";
import { enqueue, flushFor } from "@/lib/offline/outbox";
import { cancelEdit, saveEditedSession } from "../../actions";

/** Finish workout, or Save / Cancel when fixing a finished one. */
export function FinishBar({ sessionId, editing, pending, start }: { sessionId: string; editing: boolean; pending: boolean; start: TransitionStartFunction }) {
  const router = useRouter();
  const [finishNote, setFinishNote] = useState<string | null>(null);
  return (
    <>
      {editing ? (
        <form id="finish-form" onSubmit={(ev) => {
          // Editing a finished workout saves on the server, so every change has to be there first.
          ev.preventDefault();
          const fd = new FormData(ev.currentTarget);
          const cancel = (ev.nativeEvent as SubmitEvent).submitter?.getAttribute("data-cancel") === "1";
          start(async () => {
            if (!(await flushFor(sessionId))) { setFinishNote("Saving edits needs signal. Your changes are safe on this phone; try again once you're connected."); return; }
            if (cancel) await cancelEdit(sessionId);
            else await saveEditedSession(sessionId, fd);
          });
        }}>
          <div style={{ display: "flex", gap: 8 }}>
            <button className="ghost" type="submit" data-cancel="1" disabled={pending} style={{ flex: 1 }}>Cancel</button>
            <button className="btn" type="submit" disabled={pending} style={{ flex: 2 }}>Save changes</button>
          </div>
        </form>
      ) : (
        <form id="finish-form" onSubmit={(ev) => {
          ev.preventDefault();
          const fd = new FormData(ev.currentTarget);
          const s = (k: string) => { const v = String(fd.get(k) ?? "").trim(); return v || null; };
          start(async () => {
            await enqueue({ a: "finish", sessionId, feel: s("feel"), pains: fd.getAll("pain").map(String), notes: s("notes"), effort: s("effort"), at: new Date().toISOString() });
            router.push("/train?finished=1");
          });
        }}>
          <div><button className="btn" type="submit" disabled={pending}>Finish workout</button></div>
        </form>
      )}
      {finishNote ? <p style={{ margin: 0, fontSize: 16, fontWeight: 600, color: "var(--ember-text)" }}>{finishNote}</p> : null}
    </>
  );
}
