import { IconCheck } from "@/components/icons";
import { fiberTarget } from "@/lib/food-shared";

const BAD = "#f08a7a";
type Targets = { kcal: number | null; protein: number | null; carbs: number | null; fat: number | null };

/** The day's calories and macros. Drawn by the Food tab and by its on-phone copy. */
export function CaloriesCard({ kcal, protein, carbs, fat, fiber, noFiber, targets, coachLine }: {
  kcal: number; protein: number; carbs: number; fat: number; fiber: number; /** Foods that day with no fiber number. */ noFiber: number; targets: Targets; coachLine?: string | null;
}) {
  const tK = targets.kcal;
  const kcalLeft = tK != null ? Math.round(tK - kcal) : null;
  const logged = Math.round(kcal).toLocaleString("en-US");
  // EU label order: fat, carbs, fiber, protein.
  const macros = [
    { name: "Fat", eaten: fat, target: targets.fat, bar: "#f2ebd7" },
    { name: "Carbs", eaten: carbs, target: targets.carbs, bar: "var(--kingfisher)" },
    { name: "Fiber", eaten: fiber, target: fiberTarget(tK), bar: "#8fd3e3" },
    { name: "Protein", eaten: protein, target: targets.protein, bar: "var(--ember)" },
  ];
  return (
    <section className="feature" aria-label="Calories and macros" style={{ padding: 18, gap: 14, borderRadius: 20 }}>
      <div>
        <p style={{ fontSize: 16, color: "var(--on-navy-muted)", fontWeight: 600 }}>{tK == null ? "Eaten" : kcalLeft! < 0 ? "Calories over" : "Calories left"}</p>
        <p className="num" style={{ fontSize: 42, fontWeight: 800, lineHeight: 1.05, color: kcalLeft != null && kcalLeft < 0 ? BAD : undefined }}>
          {tK == null ? logged : Math.abs(kcalLeft!).toLocaleString("en-US")}
        </p>
        <p style={{ fontSize: 16, color: "var(--on-navy-muted)", fontWeight: 600, marginTop: 2 }}>
          {tK == null ? "kcal · set a target in Settings" : `${logged} eaten of ${tK.toLocaleString("en-US")}`}
        </p>
      </div>
      {tK ? (
        <div role="progressbar" aria-valuenow={Math.round(kcal)} aria-valuemax={tK} style={{ height: 10, borderRadius: 5, background: "rgba(255,255,255,.18)", overflow: "hidden", marginTop: 8 }}>
          <i style={{ display: "block", height: "100%", width: `${Math.min(100, Math.max(0, (kcal / tK) * 100))}%`, background: kcal > tK ? BAD : "#fff", borderRadius: 5 }} />
        </div>
      ) : null}
      <div style={{ display: "grid", gap: 12, paddingTop: 4 }}>
        {macros.map((m) => {
          const left = m.target != null ? Math.round(m.target - m.eaten) : null;
          // Protein and fiber are floors: reaching them is a win, never "over".
          const floor = m.name === "Protein" || m.name === "Fiber";
          const hit = floor && left != null && left <= 0;
          const pct = m.target ? Math.min(100, (m.eaten / m.target) * 100) : 0;
          return (
            <div key={m.name}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 12, fontSize: 17, fontWeight: 700, marginBottom: 6 }}>
                <span>{m.name}</span>
                <span className="num" style={{ display: "inline-flex", alignItems: "center", gap: 6, color: hit ? "#7fd8b8" : left != null && left < 0 ? BAD : undefined }}>
                  {hit ? <IconCheck size={18} /> : null}{m.target == null ? `${Math.round(m.eaten)} g eaten` : `${Math.round(m.eaten)} / ${m.target} g`}
                </span>
              </div>
              <div style={{ height: 10, borderRadius: 999, background: "var(--navy-2)", overflow: "hidden" }}>
                <div style={{ width: `${pct}%`, height: "100%", borderRadius: 999, background: hit ? "var(--jade)" : left != null && left < 0 && !floor ? BAD : m.bar }} />
              </div>
              {m.name === "Fiber" && noFiber ? (
                <p style={{ fontSize: 15, color: "var(--on-navy-muted)", marginTop: 6 }}>Missing for {noFiber} {noFiber === 1 ? "food" : "foods"}, so it may be higher.</p>
              ) : null}
            </div>
          );
        })}
      </div>
      {coachLine ? (
        <p style={{ borderTop: "1px solid var(--navy-2)", paddingTop: 12, fontSize: 16, fontWeight: 600, lineHeight: 1.45, margin: 0 }}>
          <span style={{ color: "var(--accent-on-navy)", fontWeight: 800 }}>Coach</span> · {coachLine}
        </p>
      ) : null}
    </section>
  );
}
