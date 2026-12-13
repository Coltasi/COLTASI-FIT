"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { IconX } from "@/components/icons";
import { ideaTotals, type Idea, type IdeaFood } from "@/lib/meal-idea";
import { logIdea, suggestMeal } from "./meal-actions";
import { refreshFood } from "@/lib/offline/food";

const amountText = (f: IdeaFood) =>
  f.unit === "g" ? `${Math.round(f.amount)} g` : f.amount === 1 ? "1 serving" : `${f.amount} servings`;

function title(foods: IdeaFood[]) {
  const s = foods.map((f) => f.short);
  const t = s.length > 1 ? `${s.slice(0, -1).join(", ")} & ${s[s.length - 1]}` : s[0] ?? "Meal";
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** Food tab: a "Meal idea" button that turns into a meal sized to what's left today. Swap any food; log it all in one tap. */
export function MealIdea() {
  const router = useRouter();
  const [idea, setIdea] = useState<Idea | null>(null);
  const [pick, setPick] = useState<number[]>([]);
  const [seen, setSeen] = useState<string[]>([]);
  const [spin, setSpin] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const [loading, startLoad] = useTransition();
  const [logging, startLog] = useTransition();

  const load = (turn = spin) => startLoad(async () => {
    setErr(null);
    const r = await suggestMeal(seen, turn);
    if ("error" in r) { setErr(r.error); return; }
    setIdea(r);
    setPick(r.parts.map(() => 0));
    // Remember the main foods shown, so the next idea is built around different ones.
    setSeen((s) => [...s, ...r.parts.map((o) => o[0].name)].slice(-12));
  });

  if (!idea) {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <button type="button" onClick={() => load()} disabled={loading}
          style={{ height: 56, borderRadius: 16, border: "2px solid var(--kingfisher)", background: "var(--surface)", color: "var(--navy)",
            fontSize: 18, fontWeight: 800, display: "flex", alignItems: "center", justifyContent: "center", gap: 10, cursor: "pointer", opacity: loading ? 0.7 : 1 }}>
          <Spark />{loading ? "Thinking up a meal…" : "Meal idea"}
        </button>
        {err ? <p role="alert" style={{ fontSize: 16, fontWeight: 600, color: "var(--crimson)", margin: 0 }}>{err}</p> : null}
      </div>
    );
  }

  const foods = idea.parts.map((opts, i) => opts[(pick[i] ?? 0) % opts.length]);
  const t = ideaTotals(foods);
  const kLeft = idea.kcalLeft != null ? idea.kcalLeft - t.kcal : null;
  const pLeft = idea.proteinLeft != null ? Math.max(0, idea.proteinLeft - t.protein) : null;
  const after = [
    kLeft != null ? `${Math.max(0, kLeft).toLocaleString("en-US")} kcal left` : null,
    pLeft != null ? (pLeft === 0 ? "protein hit" : `${pLeft} g protein to go`) : null,
  ].filter(Boolean).join(" · ");

  return (
    <section className="feature" aria-label="Meal idea" style={{ padding: 20, gap: 14, borderRadius: 20, opacity: loading ? 0.6 : 1 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span style={{ fontSize: 16, fontWeight: 600, color: "var(--on-navy-muted)" }}>Meal idea</span>
        <button type="button" onClick={() => { setIdea(null); setErr(null); }} aria-label="Close meal idea"
          style={{ width: 44, height: 44, margin: "-10px -10px -10px 0", border: 0, background: "transparent", color: "var(--on-navy-muted)", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}>
          <IconX size={20} />
        </button>
      </div>
      <h2 style={{ margin: 0, fontSize: 24, fontWeight: 800, lineHeight: 1.2 }}>{title(foods)}</h2>
      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        {foods.map((f, i) => {
          const can = idea.parts[i].length > 1;
          return (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: 10, minHeight: 44, fontSize: 16 }}>
              <span style={{ flex: 1, minWidth: 0, lineHeight: 1.3 }}>{f.name}</span>
              <span className="num" style={{ color: "var(--on-navy-muted)", whiteSpace: "nowrap" }}>{amountText(f)}</span>
              {can ? (
                <button type="button" aria-label={`Swap ${f.name}`} onClick={() => setPick((p) => p.map((v, j) => (j === i ? v + 1 : v)))}
                  style={{ width: 44, height: 44, flexShrink: 0, borderRadius: 12, border: "1px solid var(--navy-2)", background: "transparent", color: "var(--on-navy-muted)", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}>
                  <SwapIcon />
                </button>
              ) : <span style={{ width: 44, flexShrink: 0 }} />}
            </div>
          );
        })}
      </div>
      <div style={{ display: "flex", gap: 22, alignItems: "baseline", flexWrap: "wrap" }}>
        <span className="num" style={{ fontSize: 22, fontWeight: 800 }}>{t.kcal.toLocaleString("en-US")} kcal</span>
        <span className="num" style={{ fontSize: 22, fontWeight: 800, color: "#f7a06b" }}>{t.protein} g protein</span>
      </div>
      {after ? (
        <div style={{ borderTop: "1px solid var(--navy-2)", paddingTop: 12, display: "flex", flexDirection: "column", gap: 4, fontSize: 16 }}>
          <span style={{ color: "var(--on-navy-muted)" }}>After this</span>
          <span style={{ fontWeight: 600 }}>{after}</span>
        </div>
      ) : null}
      {err ? <p role="alert" style={{ fontSize: 16, fontWeight: 600, color: "#f08a7a", margin: 0 }}>{err}</p> : null}
      <div style={{ display: "flex", gap: 10 }}>
        <button type="button" className="btn" disabled={logging || loading} style={{ flex: 1, height: 50, borderRadius: 14 }}
          onClick={() => startLog(async () => {
            setErr(null);
            const r = await logIdea(foods);
            void refreshFood();
            if (r.error) { setErr(r.error); return; }
            setIdea(null); setSeen([]);
            router.refresh();
          })}>
          {logging ? "Logging…" : "Log this"}
        </button>
        <button type="button" disabled={logging || loading} onClick={() => { setSpin(spin + 1); load(spin + 1); }}
          style={{ flex: 1, height: 50, borderRadius: 14, border: "2px solid var(--kingfisher)", background: "#1e4a7e", color: "#fff", fontSize: 17, fontWeight: 800,
            display: "flex", alignItems: "center", justifyContent: "center", gap: 8, cursor: "pointer", whiteSpace: "nowrap" }}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#7fd0ee" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden
            style={{ transition: "transform 450ms ease", transform: `rotate(${spin * 180}deg)` }}>
            <path d="M16 3h5v5" /><path d="M4 20L21 3" /><path d="M21 16v5h-5" /><path d="M15 15l6 6" /><path d="M4 4l5 5" />
          </svg>
          {loading ? "Thinking…" : "Another idea"}
        </button>
      </div>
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

function SwapIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M4 8h13l-3-3M20 16H7l3 3" />
    </svg>
  );
}
