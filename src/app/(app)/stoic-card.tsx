"use client";

import { useState } from "react";
import type { StoicLine } from "@/lib/stoic";

/** Today's Stoic line at the top of Today: quote clamped to 3 lines, More reveals the rest and the plain-English take. */
export function StoicCard({ line }: { line: StoicLine }) {
  const [open, setOpen] = useState(false);
  return (
    <section aria-label="Today's Stoic line"
      style={{ background: "var(--navy-fill)", color: "#fff", borderRadius: 18, padding: "18px 20px 16px", display: "grid", gap: 12, borderLeft: "6px solid var(--ember)" }}>
      <p style={{ fontSize: 14, fontWeight: 800, letterSpacing: ".08em", color: "var(--accent-on-navy)" }}>TODAY&apos;S STOIC</p>
      <blockquote style={{ margin: 0 }}>
        <p className="disp" style={{
          fontSize: 20, fontWeight: 700, lineHeight: 1.35, color: "#fff",
          ...(open ? {} : { display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical" as const, overflow: "hidden" }),
        }}>&ldquo;{line.q}&rdquo;</p>
        {open ? (
          <footer style={{ fontSize: 16, fontWeight: 600, color: "var(--accent-on-navy)", marginTop: 10 }}>{line.a}, <cite style={{ fontStyle: "italic" }}>{line.w}</cite></footer>
        ) : null}
      </blockquote>
      {open ? (
        <p style={{ fontSize: 17, lineHeight: 1.45, color: "rgba(255,255,255,.88)", borderTop: "1px solid rgba(255,255,255,.18)", paddingTop: 12 }}>{line.t}</p>
      ) : null}
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open}
        style={{ justifySelf: "start", display: "inline-flex", alignItems: "center", gap: 6, height: 48, padding: "0 16px", borderRadius: 999, border: "1.5px solid var(--ember)", background: "transparent", color: "var(--accent-on-navy)", fontSize: 16, fontWeight: 700, fontFamily: "inherit", cursor: "pointer" }}>
        {open ? "Less" : "More"}
        <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden style={{ transform: open ? "rotate(180deg)" : "none" }}>
          <path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
    </section>
  );
}
