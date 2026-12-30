"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { IconX } from "@/components/icons";
import { dishTitle, fitPlate, ideaTotals, overs, type Idea, type IdeaFood } from "@/lib/meal-idea";
import { logIdea, suggestMeal } from "./meal-actions";
import { refreshFood } from "@/lib/offline/food";

const amountText = (f: IdeaFood) =>
  f.unit === "g" || f.unit === "ml" ? `${Math.round(f.amount)} ${f.unit}` : f.amount === 1 ? "1 serving" : `${f.amount} servings`;

const ROWS = [["kcal", "Calories"], ["fat", "Fat"], ["carbs", "Carbs"], ["protein", "Protein"]] as const;
const num = (x: number) => Math.round(x).toLocaleString("en-US");

/** Food tab: a "Meal idea" button that turns into a meal sized to what's left today. Tap a food to swap it; log it all in one tap. */
export function MealIdea() {
  const router = useRouter();
  const [idea, setIdea] = useState<Idea | null>(null);
  const [pick, setPick] = useState<number[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [logErr, setLogErr] = useState<string | null>(null);
  const [loading, startLoad] = useTransition();
  const [logging, startLog] = useTransition();

  // Portions are re-sized after every swap, so the rest of the plate adjusts around the new food.
  const foods = useMemo(
    () => (idea ? fitPlate(idea.parts.map((opts, i) => opts[(pick[i] ?? 0) % opts.length]), idea.goal).foods : []),
    [idea, pick],
  );

  const load = () => startLoad(async () => {
    setErr(null);
    setLogErr(null);
    const seen = readSeen();
    const r = await suggestMeal(seen);
    if ("error" in r) { setErr(r.error); return; }
    setIdea(r);
    setPick(r.parts.map(() => 0));
    writeSeen([...seen.filter((t) => t !== r.title), r.title]);
  });

  if (!idea) {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <button type="button" onClick={load} disabled={loading}
          style={{ height: 56, borderRadius: 16, border: "2px solid var(--kingfisher)", background: "var(--surface)", color: "var(--navy)",
            fontSize: 18, fontWeight: 800, display: "flex", alignItems: "center", justifyContent: "center", gap: 10, cursor: "pointer", opacity: loading ? 0.7 : 1 }}>
          <Spark />{loading ? "Thinking up a meal…" : "Meal idea"}
        </button>
        {err ? <p role="alert" style={{ fontSize: 16, fontWeight: 600, color: "var(--bad-text)", margin: 0 }}>{err}</p> : null}
      </div>
    );
  }

  const meal = ideaTotals(foods);
  const over = overs(idea.eaten, meal, idea.target);

  return (
    <section className="card" aria-label="Meal idea" style={{ padding: 20, display: "flex", flexDirection: "column", opacity: loading ? 0.6 : 1 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
        <h2 className="sec" style={{ marginRight: "auto" }}>Meal idea</h2>
        <button type="button" disabled={logging || loading} onClick={load} aria-label="Another idea"
          style={{ width: 48, height: 48, margin: "-12px 10px -12px 0", border: 0, background: "transparent", color: "var(--kingfisher-text)", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}>
          <Refresh spinning={loading} />
        </button>
        <button type="button" onClick={() => { setIdea(null); setErr(null); setLogErr(null); }} aria-label="Close meal idea"
          style={{ width: 48, height: 48, margin: "-12px -12px -12px 0", border: 0, background: "transparent", color: "var(--muted)", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}>
          <IconX size={20} />
        </button>
      </div>

      {err ? <p role="alert" style={{ fontSize: 16, fontWeight: 600, color: "var(--bad-text)", margin: "8px 0" }}>{err}</p> : null}

      <p style={{ fontSize: 18, fontWeight: 800, lineHeight: 1.3, margin: "10px 0 6px" }}>{dishTitle(idea.title, foods)}</p>

      {foods.map((f, i) => {
        const can = idea.parts[i].length > 1;
        return (
          <button key={i} type="button" disabled={!can} aria-label={can ? `Swap ${f.name}, ${amountText(f)}` : undefined}
            onClick={() => setPick((p) => p.map((v, j) => (j === i ? v + 1 : v)))}
            style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 14, width: "100%", minHeight: 48, padding: "6px 0", border: 0, background: "transparent", color: "var(--navy)", fontSize: 16, textAlign: "left", cursor: can ? "pointer" : "default" }}>
            <span style={{ minWidth: 0, lineHeight: 1.3 }}>{f.name}</span>
            <span style={{ color: "var(--muted)", whiteSpace: "nowrap" }}>{amountText(f)}</span>
          </button>
        );
      })}

      <p style={{ fontSize: 15, color: "var(--muted)", marginTop: 8 }}>Weights are as eaten, after cooking.</p>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0,1fr))", textAlign: "center", marginTop: 12, padding: "14px 0", borderTop: "1px solid var(--line)", borderBottom: "1px solid var(--line)" }}>
        {ROWS.map(([k, label]) => (
          <div key={k}>
            <div className="num" style={{ fontSize: 22, fontWeight: 800, color: "var(--ember-text)" }}>{num(meal[k])}</div>
            <div style={{ fontSize: 15, color: "var(--muted)" }}>{k === "kcal" ? "kcal" : label}</div>
          </div>
        ))}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 68px 68px", alignItems: "baseline", textAlign: "right", fontSize: 15, color: "var(--muted)", marginTop: 20 }}>
        <span style={{ textAlign: "left", color: "var(--navy)", fontWeight: 700, fontSize: 16 }}>Your day</span>
        <span>Total</span>
        <span>Target</span>
      </div>
      {ROWS.map(([k, label]) => {
        const target = idea.target[k];
        const had = target ? Math.min(100, (idea.eaten[k] / target) * 100) : 0;
        const adds = target ? Math.min(100 - had, (meal[k] / target) * 100) : 0;
        const bad = k !== "protein" && over[k];
        return (
          <div key={k} style={{ marginTop: 14 }}>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 68px 68px", textAlign: "right", marginBottom: 6 }}>
              <span style={{ textAlign: "left" }}>{label}</span>
              <span className="num" style={{ color: bad ? "var(--bad-text)" : "var(--navy)" }}>{num(idea.eaten[k] + meal[k])}</span>
              <span className="num" style={{ color: "var(--muted)", fontWeight: 500 }}>{target == null ? "–" : num(target)}</span>
            </div>
            <div aria-hidden style={{ display: "flex", height: 6, borderRadius: 3, overflow: "hidden", background: "var(--track)" }}>
              <div style={{ width: `${had}%`, background: bad ? "var(--crimson)" : "var(--navy-fill)" }} />
              <div style={{ width: `${adds}%`, background: bad ? "var(--crimson)" : "var(--ember)" }} />
            </div>
          </div>
        );
      })}
      {idea.gaps ? <p style={{ fontSize: 15, color: "var(--muted)", marginTop: 14 }}>Some foods logged today have no fat or carbs, so those totals may be low.</p> : null}

      {logErr ? <p role="alert" style={{ fontSize: 16, fontWeight: 600, color: "var(--bad-text)", marginTop: 14 }}>{logErr}</p> : null}
      <button type="button" className="btn" disabled={logging || loading} style={{ marginTop: 22 }}
        onClick={() => startLog(async () => {
          setLogErr(null);
          const r = await logIdea(foods);
          void refreshFood();
          if (r.error) { setLogErr(r.error); return; }
          setIdea(null);
          router.refresh();
        })}>
        {logging ? "Logging…" : "Log this meal"}
      </button>
    </section>
  );
}

function Spark() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="var(--kingfisher)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1" />
    </svg>
  );
}

/** Dishes already shown on this phone, oldest first, so ideas stay new between visits. */
const SEEN_KEY = "meal-idea-seen";
function readSeen(): string[] {
  try { const v = JSON.parse(localStorage.getItem(SEEN_KEY) ?? "[]"); return Array.isArray(v) ? v : []; } catch { return []; }
}
function writeSeen(titles: string[]) {
  try { localStorage.setItem(SEEN_KEY, JSON.stringify(titles.slice(-80))); } catch {}
}

function Refresh({ spinning }: { spinning: boolean }) {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden
      className={spinning ? "animate-spin" : undefined}>
      <path d="M20 11a8 8 0 0 0-14.9-3M4 4v4h4M4 13a8 8 0 0 0 14.9 3M20 20v-4h-4" />
    </svg>
  );
}
