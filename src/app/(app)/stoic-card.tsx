import { CoachMark } from "@/components/ui";
import type { StoicLine } from "@/lib/stoic";

/** Today's Stoic line at the top of Today: the quote, who said it, and a short take in plain English. */
export function StoicCard({ line }: { line: StoicLine }) {
  return (
    <section className="card cream" aria-label="Today's Stoic line" style={{ padding: "18px 18px 16px", display: "grid", gap: 12, borderLeft: "5px solid var(--rust)" }}>
      <p style={{ fontSize: 14, fontWeight: 800, letterSpacing: ".06em", color: "var(--rust)" }}>TODAY&apos;S STOIC</p>
      <blockquote style={{ margin: 0 }}>
        <p className="disp" style={{ fontSize: 22, fontWeight: 700, lineHeight: 1.35, color: "var(--navy)" }}>&ldquo;{line.q}&rdquo;</p>
        <footer style={{ fontSize: 16, fontWeight: 600, color: "var(--muted)", marginTop: 8 }}>{line.a}, <cite style={{ fontStyle: "italic" }}>{line.w}</cite></footer>
      </blockquote>
      <div style={{ display: "flex", gap: 10, alignItems: "flex-start", borderTop: "1px solid #ead8cb", paddingTop: 12 }}>
        <CoachMark size={24} />
        <p style={{ fontSize: 17, lineHeight: 1.45, color: "var(--navy)" }}>{line.t}</p>
      </div>
    </section>
  );
}
