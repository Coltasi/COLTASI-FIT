"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { SessionView } from "./session-view";
import { saveSnapshot } from "@/lib/offline/outbox";
import type { LiveProps, Snapshot } from "@/lib/offline/types";

const viewKey = (p: LiveProps) => p.exercises.map((e) => `${e.id}:${e.sets.length}`).join(",");

/**
 * The workout screen as the server sent it, plus any changes still waiting on this phone, so a
 * set logged with no signal never disappears when the page reloads. Also saves the result on the
 * phone, which is what the workout opens from when there's no signal at all.
 */
export function LiveSession({ props }: { props: LiveProps }) {
  const [snap, setSnap] = useState<Snapshot | null>(null);
  useEffect(() => {
    let live = true;
    saveSnapshot(props)
      .then((s) => { if (live) setSnap(s); })
      .catch(() => { if (live) setSnap({ props, savedAt: Date.now() }); });
    return () => { live = false; };
  }, [props]);
  return <SavedWorkout snap={snap} />;
}

/** Draws a saved workout: the live screen, or a note that it's finished and waiting to sync. */
export function SavedWorkout({ snap }: { snap: Snapshot | null }) {
  if (!snap) return <main className="screen" aria-busy="true" />;
  if (snap.finished) return <FinishedOnPhone title={snap.props.session.title} />;
  return <SessionView key={viewKey(snap.props)} {...snap.props} />;
}

export function FinishedOnPhone({ title }: { title: string }) {
  return (
    <main className="screen">
      <div className="card" style={{ padding: 20, display: "flex", flexDirection: "column", gap: 12 }}>
        <h1 className="disp" style={{ fontSize: 26 }}>{title} is finished</h1>
        <p style={{ fontSize: 17, lineHeight: 1.45, margin: 0 }}>
          It&apos;s saved on your phone and goes to your history as soon as you have signal. Coach reads it then.
        </p>
        <Link prefetch={false} href="/train" className="btn">Back to Train</Link>
      </div>
    </main>
  );
}
