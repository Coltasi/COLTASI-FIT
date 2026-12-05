import type { StoicLine } from "@/lib/stoic";

/** Today's Stoic line at the top of Today: navy card, white quote, terracotta accents, and a short take in plain English. */
export function StoicCard({ line }: { line: StoicLine }) {
  return (
    <section aria-label="Today's Stoic line"
      style={{ background: "var(--navy-fill)", color: "#fff", borderRadius: 18, padding: "20px 20px 18px", display: "grid", gap: 14, borderLeft: "6px solid var(--ember)" }}>
      <p style={{ fontSize: 14, fontWeight: 800, letterSpacing: ".08em", color: "var(--ember)" }}>TODAY&apos;S STOIC</p>
      <blockquote style={{ margin: 0 }}>
        <p className="disp" style={{ fontSize: 22, fontWeight: 700, lineHeight: 1.35, color: "#fff" }}>&ldquo;{line.q}&rdquo;</p>
        <footer style={{ fontSize: 16, fontWeight: 600, color: "var(--ember)", marginTop: 10 }}>{line.a}, <cite style={{ fontStyle: "italic" }}>{line.w}</cite></footer>
      </blockquote>
      <p style={{ fontSize: 17, lineHeight: 1.45, color: "rgba(255,255,255,.88)", borderTop: "1px solid rgba(255,255,255,.18)", paddingTop: 12 }}>{line.t}</p>
    </section>
  );
}
