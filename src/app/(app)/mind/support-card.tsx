/** Shown instead of anything upbeat when a check-in suggests the person may be thinking about harming themselves. */
export function SupportCard() {
  return (
    <section className="card cream" style={{ padding: 18, display: "grid", gap: 12 }} aria-label="Support">
      <p className="sec">Talk to someone today</p>
      <p style={{ fontSize: 16, lineHeight: 1.45 }}>
        Sounds like a heavy day. You don&apos;t have to handle it alone. Call or text someone you trust, or a support line, now rather than later.
      </p>
      <div style={{ display: "grid", gap: 8 }}>
        <a className="btn" href="tel:024">Call 024 (Spain, 24/7)</a>
        <a className="ghost" href="tel:988">Call 988 (US, 24/7)</a>
        <a className="ghost" href="tel:112">Emergency: 112</a>
      </div>
      <p className="cap">If you&apos;re on medication, tell your prescriber how you&apos;ve been feeling too.</p>
    </section>
  );
}
