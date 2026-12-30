import Link from "next/link";
import type { ReactNode } from "react";
import { BackToTab } from "./came-from";
import { IconBack, IconChevron, IconGear } from "./icons";

/**
 * Compact brand line: small bird + wordmark, with the Settings gear on the right of every tab.
 * Tapping the logo also opens Settings. Page actions (`right`) sit to the left of the gear.
 */
export function BrandRow({ right, gear = false }: { right?: ReactNode; gear?: boolean }) {
  return (
    <div className="brand-row" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", minHeight: 44, gap: 8 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, color: "var(--navy)", minHeight: 44 }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/coltasi-bird.svg" alt="" width={30} height={30} />
        <span className="disp brand-word" style={{ fontSize: 15, letterSpacing: "0.06em", textTransform: "uppercase", fontWeight: 800, whiteSpace: "nowrap" }}>Coltasi Fit</span>
      </div>
      <div className="brand-actions" style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
        {right}
        {gear ? <Link prefetch={false} href="/settings" className="iconbtn" aria-label="Settings"><IconGear /></Link> : null}
      </div>
    </div>
  );
}

/** Tab-level page header: brand line, big title, optional context line under it. */
export function PageHeader({ title, sub, right, above, gear, aboveGap = 6 }: { title: ReactNode; sub?: ReactNode; right?: ReactNode; above?: ReactNode; gear?: boolean; aboveGap?: number }) {
  return (
    <header style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <BrandRow right={right} gear={gear} />
      <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 6 }}>
        {above ? <p className="cap" style={{ fontSize: 16, marginBottom: aboveGap - 6 }}>{above}</p> : null}
        <h1 className="ptitle">{title}</h1>
        {sub ? <div className="cap" style={{ fontSize: 16 }}>{sub}</div> : null}
      </div>
    </header>
  );
}

/** Section heading with an optional right-hand link or summary. */
export function Section({ title, right, children, gap = 12 }: { title: ReactNode; right?: ReactNode; children: ReactNode; gap?: number }) {
  return (
    <section style={{ display: "flex", flexDirection: "column", gap }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12 }}>
        <h2 className="sec">{title}</h2>
        {right ? <div style={{ fontSize: 15, fontWeight: 600 }}>{right}</div> : null}
      </div>
      {children}
    </section>
  );
}

/** `toTab`: this page opens from several tabs, so Back returns to the one you came from. */
export function BackHeader({ href, label, eyebrow, title, eyebrowColor, toTab }: {
  href: string; label: string; eyebrow?: string; title: string; eyebrowColor?: string; toTab?: boolean;
}) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
      {toTab ? <BackToTab href={href} label={label} /> : <Link prefetch={false} href={href} className="iconbtn" aria-label={`Back to ${label}`}><IconBack /></Link>}
      <div>
        {eyebrow ? <p className="lab" style={eyebrowColor ? { color: eyebrowColor } : undefined}>{eyebrow}</p> : null}
        <h1 className="disp" style={{ fontSize: 26, lineHeight: 1.15, marginTop: eyebrow ? 2 : 0 }}>{title}</h1>
      </div>
    </div>
  );
}

export function CoachMark({ size = 22 }: { size?: number }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src="/brand/coltasi-bird.svg" alt="" width={size} height={size} />;
}

export function SectionLabel({ children }: { children: ReactNode }) {
  return <h2 className="sec" style={{ margin: "4px 0 6px" }}>{children}</h2>;
}

/** A row that takes you somewhere: always a padded button with a chevron, never plain text. */
export function NavRow({ href, title, sub, value, dot, right }: {
  href: string; title: ReactNode; sub?: ReactNode; value?: ReactNode; dot?: "ok" | "bad"; right?: ReactNode;
}) {
  return (
    <Link prefetch={false} href={href} className="navbtn">
      {dot ? <span className={dot === "ok" ? "dot-ok" : "dot-bad"} aria-hidden /> : null}
      <span style={{ flex: 1, minWidth: 0 }}>
        <span className="t" style={{ display: "block" }}>{title}</span>
        {sub ? <span className="s" style={{ display: "block" }}>{sub}</span> : null}
      </span>
      {value != null ? <span className="v">{value}</span> : null}
      {right}
      <IconChevron className="chev" />
    </Link>
  );
}
