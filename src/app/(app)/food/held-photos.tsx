"use client";

import { useState } from "react";
import { MAX_TRIES, readPhotos, removePhoto, usePhotos, type HeldPhoto } from "@/lib/offline/food-photos";
import { useSync } from "@/lib/offline/use-sync";
import { fmtDate } from "@/lib/dates";

/** Photos taken with no signal, waiting to be read. They aren't counted in the totals yet. */
export function HeldPhotos({ day, onType }: { day?: string; onType?: (p: HeldPhoto) => void }) {
  const photos = usePhotos();
  const { online } = useSync();
  const [busy, setBusy] = useState<string | null>(null);
  if (!photos.length) return null;
  return (
    <section className="card" aria-label="Photos waiting to be read" style={{ padding: 16, display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 14, border: "2px solid var(--kingfisher)" }}>
      <div>
        <h2 className="sec">Waiting to read</h2>
        <p style={{ fontSize: 16, color: "var(--muted)", lineHeight: 1.4, marginTop: 4 }}>Not in your totals until read.</p>
      </div>
      {photos.map((p) => {
        const gaveUp = p.tries >= MAX_TRIES;
        return (
          <div key={p.id} style={{ display: "grid", gap: 10 }}>
            <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.photo} alt="" style={{ width: 64, height: 64, borderRadius: 12, objectFit: "cover", flexShrink: 0 }} />
              <div style={{ minWidth: 0 }}>
                <p style={{ fontSize: 17, fontWeight: 700, lineHeight: 1.3 }}>{p.name || "Photo"}</p>
                <p style={{ fontSize: 16, color: "var(--muted)" }}>{Math.round(p.grams)} g{day && p.day !== day ? ` · ${fmtDate(p.day)}` : ""}</p>
                {p.problem ? <p style={{ fontSize: 16, fontWeight: 600, color: "var(--ember-text)" }}>{p.problem}</p> : null}
              </div>
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {online && (gaveUp || p.problem) ? (
                <button type="button" className="btn2" disabled={!!busy} onClick={async () => { setBusy(p.id); await readPhotos(p.id); setBusy(null); }}>
                  {busy === p.id ? "Reading…" : "Try again"}
                </button>
              ) : null}
              {/* eslint-disable-next-line @next/next/no-location-assign-relative-destination -- a full load, so it works with no signal */}
              <button type="button" className="btn2" onClick={() => (onType ? onType(p) : window.location.assign(`/food/live?view=type&photo=${p.id}`))}>Type it in</button>
              <button type="button" className="btn2" onClick={() => { if (confirm("Remove this photo? It hasn't been logged yet.")) void removePhoto(p.id); }}>Remove</button>
            </div>
          </div>
        );
      })}
    </section>
  );
}
