"use client";

import { useState } from "react";
import { estimateMeals, removeMeal, useMeals } from "@/lib/offline/food-meals";
import { MAX_TRIES } from "@/lib/offline/food-photos";
import { useSync } from "@/lib/offline/use-sync";
import { fmtDate } from "@/lib/dates";

/** Meals described with no signal, waiting for an estimate. They aren't counted in the totals yet. */
export function HeldMeals({ day }: { day?: string }) {
  const meals = useMeals();
  const { online } = useSync();
  const [busy, setBusy] = useState<string | null>(null);
  if (!meals.length) return null;
  return (
    <section className="card" aria-label="Meals waiting for an estimate" style={{ padding: 16, display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 14, border: "2px solid var(--kingfisher)" }}>
      <div>
        <h2 className="sec">Waiting to estimate</h2>
        <p style={{ fontSize: 16, color: "var(--muted)", lineHeight: 1.4, marginTop: 4 }}>Not in your totals until you have signal.</p>
      </div>
      {meals.map((m) => (
        <div key={m.id} style={{ display: "grid", gap: 10 }}>
          <div>
            <p style={{ fontSize: 17, fontWeight: 700, lineHeight: 1.3, overflowWrap: "anywhere" }}>{m.text}</p>
            {m.place || (day && m.day !== day) ? <p style={{ fontSize: 16, color: "var(--muted)" }}>{[m.place, day && m.day !== day ? fmtDate(m.day) : null].filter(Boolean).join(" · ")}</p> : null}
            {m.problem ? <p style={{ fontSize: 16, fontWeight: 600, color: "var(--ember-text)" }}>{m.problem}</p> : null}
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {online && m.tries >= MAX_TRIES ? (
              <button type="button" className="btn2" disabled={!!busy} onClick={async () => { setBusy(m.id); await estimateMeals(m.id); setBusy(null); }}>
                {busy === m.id ? "Estimating…" : "Try again"}
              </button>
            ) : null}
            <button type="button" className="btn2" onClick={() => { if (confirm("Remove this meal? It hasn't been logged yet.")) void removeMeal(m.id); }}>Remove</button>
          </div>
        </div>
      ))}
    </section>
  );
}
