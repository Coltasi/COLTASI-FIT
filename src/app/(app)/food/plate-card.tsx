import Link from "next/link";
import type { Plate } from "@/lib/plate";
import { fmtDate } from "@/lib/dates";


/** Nutrition: the last 14 days of food as easy swaps, best protein, and entries that look wrong. */
export function PlateCard({ plate }: { plate: Plate }) {
  const { swaps, best, checks } = plate;
  return (
    <section id="plate" aria-label="Nutrition" style={{ display: "flex", flexDirection: "column", gap: 14, scrollMarginTop: 16 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
        <h2 style={{ fontSize: 22, fontWeight: 800, color: "var(--navy)", margin: 0 }}>Nutrition</h2>
        <span style={{ fontSize: 16, fontWeight: 600, color: "var(--muted)" }}>Last 14 days</span>
      </div>

      {!swaps.length && !best.length && !checks.length ? <p style={{ fontSize: 17 }}>Log a few full days and easy swaps show here.</p> : null}

      {swaps.length ? (
        <div>
          <p style={sectionTitle}>Easy swaps</p>
          <p style={sectionSub}>Protein you get from 100 kcal</p>
          <div className="card" style={{ padding: "0 18px", borderRadius: 16 }}>
            {swaps.map((s, i) => (
              <div key={s.name} style={{ padding: "14px 0", borderTop: i ? "1px solid var(--line-soft)" : undefined }}>
                <div style={rowLine}>
                  <span>{s.name}</span>
                  <span className="num" style={{ color: "var(--ember-text)", fontWeight: 800 }}>{s.per100} g</span>
                </div>
                <div style={{ ...rowLine, fontSize: 16, color: "var(--kingfisher-text)", marginTop: 4 }}>
                  <span>{s.swap ? `Swap for ${s.swap}` : "Use less of it"}</span>
                  {s.swapPer100 ? <span className="num" style={{ color: "var(--good-text)", fontWeight: 800, whiteSpace: "nowrap" }}>{s.swapPer100} g</span> : null}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {best.length ? (
        <div>
          <p style={sectionTitle}>Your best protein</p>
          <p style={sectionSub}>Eat more of these</p>
          <div className="card" style={{ padding: "6px 18px", borderRadius: 16 }}>
            {best.map((b, i) => (
              <div key={b.name} style={{ ...rowLine, padding: "10px 0", borderTop: i ? "1px solid var(--line-soft)" : undefined }}>
                <span>{b.name}</span>
                <span className="num" style={{ color: "var(--good-text)", fontWeight: 800 }}>{b.per100} g</span>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {checks.map((c) => (
        <div key={c.id} style={{ background: "var(--tint-ember)", border: "1.5px solid var(--ember)", borderRadius: 16, padding: "14px 16px", display: "flex", flexDirection: "column", gap: 10 }}>
          <p style={{ fontSize: 17, fontWeight: 800, color: "var(--ember-text)", margin: 0 }}>Check this entry</p>
          <p style={{ fontSize: 16, lineHeight: 1.45, color: "var(--navy)", margin: 0 }}>
            {c.name} on {fmtDate(c.day)} says {c.kcal} kcal, but its fat, carbs and protein add up to {c.adds}. One of the numbers is wrong.
          </p>
          <Link prefetch={false} href={`/food?day=${c.day}&edit=1&item=${c.id}`} className="btn" style={{ alignSelf: "flex-start", height: 48, padding: "0 18px", fontSize: 16, boxShadow: "none" }}>Fix entry</Link>
        </div>
      ))}
    </section>
  );
}

const sectionTitle = { fontSize: 18, fontWeight: 800, color: "var(--navy)", margin: 0 } as const;
const sectionSub = { fontSize: 15, color: "var(--muted)", margin: "2px 0 8px" } as const;
const rowLine = { display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12, fontSize: 17, fontWeight: 600, color: "var(--navy)" } as const;
