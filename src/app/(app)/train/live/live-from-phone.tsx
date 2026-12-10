"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { SavedWorkout } from "../session/[id]/live-session";
import { getSnapshot, load, openSnapshot } from "@/lib/offline/outbox";
import type { Snapshot } from "@/lib/offline/types";

export function LiveFromPhone() {
  const [found, setFound] = useState<{ id: string | null; snap: Snapshot | null } | null>(null);
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("id");
    load()
      .then(() => (id ? getSnapshot(id) : openSnapshot()))
      .then((s) => setFound({ id, snap: s ?? null }))
      .catch(() => setFound({ id, snap: null }));
  }, []);
  const id = found?.id ?? null;
  const snap = found ? found.snap ?? "none" : null;
  if (snap === "none") {
    return (
      <main className="screen">
        <div className="card" style={{ padding: 20, display: "flex", flexDirection: "column", gap: 12 }}>
          <h1 className="disp" style={{ fontSize: 26 }}>This workout isn&apos;t on this phone</h1>
          <p style={{ fontSize: 17, lineHeight: 1.45, margin: 0 }}>
            It was started somewhere else, or before offline logging existed. It opens once you have signal.
          </p>
          {id ? <a href={`/train/session/${id}`} className="btn">Try again</a> : null}
          <Link prefetch={false} href="/train" className="btn2">Back to Train</Link>
        </div>
      </main>
    );
  }
  return <SavedWorkout snap={snap} />;
}
