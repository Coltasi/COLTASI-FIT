"use client";

import Link from "next/link";
import { IconChevron } from "@/components/icons";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { addDays, daysBetween, fmtShort, weekStartOf } from "@/lib/dates";
import { logHabit } from "./actions";

export type Habit = { id: string; name: string; kind: "build" | "cut"; line: string | null; source: "breathwork" | "journaling" | null; created_on: string; done: Record<string, boolean> };

const WEEKS = 8;
const TEAL = "#1d6a63";
const ASKED = "breathwork-asked";
const GOOD = { label: "Good", fg: "var(--jade)", bg: "var(--tint-jade)" };
const MID = { label: "Average", fg: "var(--ember)", bg: "var(--tint-ember)" };
const BAD = { label: "Bad", fg: "var(--crimson)", bg: "var(--tint-crimson)" };

/** Build habits count yes days out of days passed. Cut habits count no days out of days answered. */
function weekScore(h: Habit, start: string, today: string) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i)).filter((d) => d <= today);
  const answered = days.filter((d) => d in h.done);
  // Ticked and watch habits have no "no" button: a week since the start with nothing ticked counts as none.
  if (!answered.length && (h.kind === "cut" || start < weekStartOf(h.created_on) || !days.length)) return null;
  const yes = answered.filter((d) => h.done[d]).length;
  // Habits with older history (check-ins, the watch) count every day: only counting their yes days would read as perfect.
  const of = h.kind === "cut" ? answered.length : days.filter((d) => h.source || d >= h.created_on || d in h.done).length;
  const good = h.kind === "cut" ? answered.length - yes : yes;
  const ratio = good / of;
  return { yes, of, ratio, tone: ratio >= 0.7 ? GOOD : ratio >= 0.4 ? MID : BAD };
}

/** compact is the Today screen's card: the line and today's ticks, with trends left on Mind. */
export function HabitsSection({ habits, today, compact = false }: { habits: Habit[]; today: string; compact?: boolean }) {
  const [day, setDay] = useState(today);
  const [open, setOpen] = useState(false);
  const [local, setLocal] = useState<Record<string, boolean>>({});
  const [picked, setPicked] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [, start] = useTransition();
  const router = useRouter();
  // Only worth asking Garmin while today or yesterday has no breathwork yet.
  const watched = habits.some((h) => h.source === "breathwork" && !(h.done[today] && h.done[addDays(today, -1)]));

  // Ask Garmin for new breathwork sessions each time the page opens.
  useEffect(() => {
    if (!watched || !navigator.onLine) return;
    // Today and Mind both ask, so leave two minutes between calls.
    try {
      if (Date.now() - Number(sessionStorage.getItem(ASKED) ?? 0) < 120_000) return;
      sessionStorage.setItem(ASKED, String(Date.now()));
    } catch { /* storage blocked: just ask */ }
    createClient().functions.invoke("garmin-breathwork").then(({ data, error }) => {
      if (error) setError("Couldn't reach Garmin for breathwork.");
      else if (data?.added) router.refresh();
    });
  }, [watched, router]);

  const rows = habits.map((h) => {
    const done = { ...h.done };
    for (const [k, v] of Object.entries(local)) {
      const [id, d] = k.split("|");
      if (id === h.id) done[d] = v;
    }
    return { ...h, done };
  });
  // One line a day, in turn: the habit's line holds one per row.
  const lines = habits.find((h) => h.line)?.line?.split("\n").filter(Boolean) ?? [];
  const line = lines[daysBetween("2026-12-27", today) % lines.length];
  const weeks = Array.from({ length: WEEKS }, (_, i) => addDays(weekStartOf(today), -7 * (WEEKS - 1 - i)));

  // The line shows at the top and has nothing to tick.
  const shownRows = rows.filter((h) => !h.line);
  const daily = shownRows.filter((h) => h.kind === "build");
  const vices = shownRows.filter((h) => h.kind === "cut");

  // Done means today's ticks are in and every vice has a yes or no.
  const left = shownRows.filter((h) => (h.kind === "build" ? h.done[today] !== true : !(today in h.done))).length;

  const answer = (id: string, done: boolean) => {
    const key = `${id}|${day}`;
    const forDay = day;
    setError(null);
    setLocal((x) => ({ ...x, [key]: done }));
    start(async () => {
      const r = await logHabit(id, forDay, done).catch(() => ({ error: "Couldn't save. Check your signal and try again." }));
      if (r.error) {
        setError(r.error);
        setLocal((x) => Object.fromEntries(Object.entries(x).filter(([k]) => k !== key)));
      }
    });
  };

  const trend = (h: Habit) => {
          const scores = weeks.map((w) => ({ w, s: weekScore(h, w, today) }));
          const shown = scores.find((x) => x.w === (picked[h.id] ?? weeks[WEEKS - 1]))!;
          return (
            <div key={h.id} style={{ display: "grid", gap: 6 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <span style={{ fontSize: 17, fontWeight: 700 }}>{h.name}</span>
                {shown.s ? <span className="tag" style={{ background: shown.s.tone.bg, color: shown.s.tone.fg }}>{shown.s.tone.label}</span> : <span className="tag neutral">No data</span>}
              </div>
              <div style={{ display: "grid", gridTemplateColumns: `repeat(${WEEKS}, minmax(0,1fr))`, gap: 4 }}>
                {scores.map(({ w, s }) => (
                  <button key={w} type="button" aria-label={`Week of ${fmtShort(w)}: ${s ? s.tone.label : "No data"}`} onClick={() => setPicked((p) => ({ ...p, [h.id]: w }))}
                    style={{ height: 48, padding: 0, border: 0, background: "transparent", display: "flex", alignItems: "flex-end", cursor: "pointer" }}>
                    <span style={{ display: "block", width: "100%", borderRadius: 4, height: s ? Math.max(10, Math.round(s.ratio * 48)) : 4, background: s ? s.tone.fg : "var(--line-strong)" }} />
                  </button>
                ))}
              </div>
              <span className="cap">Week of {fmtShort(shown.w)}: {shown.s ? `${shown.s.yes} of ${shown.s.of} days${h.kind === "cut" ? " yes" : ""}` : "nothing logged"}</span>
            </div>
          );
        };

  const lineText = (
    <>
      <p style={{ fontSize: 14, fontWeight: 800, letterSpacing: ".06em" }}>TODAY&apos;S LINE</p>
      <p className="disp" style={{ fontSize: 30, fontWeight: 800, lineHeight: 1.15, marginTop: 4 }}>{line}</p>
    </>
  );

  return (
    <>
      {line && !compact ? (
        <section aria-label="Your line" style={{ background: TEAL, color: "#fff", borderRadius: 18, padding: "18px 18px 20px" }}>
          {lineText}
        </section>
      ) : null}

      <section className="card" style={{ padding: 0, overflow: "hidden" }}>
        {compact ? (
          // On Today the line and the way into the ticks are one teal block, set against the orange workout card.
          <div style={{ background: TEAL, color: "#fff", padding: "16px 16px 14px", display: "grid", gap: 14 }}>
            {line ? <div>{lineText}</div> : null}
            <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)}
              style={{ display: "flex", alignItems: "center", gap: 10, minHeight: 48, padding: "0 12px 0 14px", border: 0, borderRadius: 12, background: "#fff", color: TEAL, font: "inherit", fontSize: 17, fontWeight: 800, textAlign: "left", cursor: "pointer" }}>
              <span style={{ flex: 1 }}>Habits</span>
              <span>{left ? `${left} left` : "Done \u2713"}</span>
              <span aria-hidden style={{ display: "flex", transform: open ? "rotate(90deg)" : "none" }}><IconChevron /></span>
            </button>
          </div>
        ) : null}
        <div style={{ padding: compact && !open ? 0 : 16, display: "grid", gap: 14 }}>
        {compact ? null : <p className="sec">Habits</p>}
        {compact && !open ? null : (
        <>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          {([[today, "Today"], [addDays(today, -1), "Yesterday"]] as const).map(([d, l]) => (
            <button key={d} type="button" className={`chip${day === d ? " on" : ""}`} aria-pressed={day === d} onClick={() => setDay(d)}>{l}</button>
          ))}
        </div>
        {daily.map((h) => {
          const on = h.done[day] === true;
          return (
            <div key={h.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, minHeight: 44 }}>
              <span style={{ fontSize: 17, fontWeight: 700 }}>{h.name}</span>
              {h.source === "breathwork" ? (
                <span className={`tag ${on ? "jade" : "neutral"}`}>{on ? "Done, from Garmin" : "Not on Garmin yet"}</span>
              ) : (
                <button type="button" role="checkbox" aria-checked={on} aria-label={h.name} onClick={() => answer(h.id, !on)}
                  style={{ width: 44, height: 44, borderRadius: 12, fontSize: 24, fontWeight: 800, cursor: "pointer", flexShrink: 0, color: "#fff",
                    border: `2px solid ${on ? GOOD.fg : "var(--line-strong)"}`, background: on ? GOOD.fg : "var(--surface)" }}>
                  {on ? "\u2713" : ""}
                </button>
              )}
            </div>
          );
        })}
        {vices.length ? (
          <details>
            <summary style={{ minHeight: 44, display: "list-item", paddingTop: 10, fontSize: 17, fontWeight: 700, cursor: "pointer" }}>Vices</summary>
            <div style={{ display: "grid", gap: 14, paddingTop: 8 }}>
              {vices.map((h) => (
                <div key={h.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                  <span style={{ fontSize: 17, fontWeight: 700 }}>{h.name}</span>
                  <span style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                    {([true, false] as const).map((v) => {
                      const on = h.done[day] === v;
                      const tone = v ? BAD : GOOD;
                      return (
                        <button key={String(v)} type="button" aria-pressed={on} aria-label={`${h.name}: ${v ? "Yes" : "No"}`} onClick={() => answer(h.id, v)}
                          style={{ minWidth: 60, minHeight: 44, borderRadius: 12, font: "inherit", fontSize: 16, fontWeight: 700, cursor: "pointer",
                            border: `1px solid ${on ? tone.fg : "var(--line-strong)"}`, background: on ? tone.fg : "var(--surface)", color: on ? "#fff" : "var(--navy)" }}>
                          {v ? "Yes" : "No"}
                        </button>
                      );
                    })}
                  </span>
                </div>
              ))}
            </div>
          </details>
        ) : null}
        {error ? <p className="err">{error}</p> : null}
        {compact ? <Link prefetch={false} href="/mind" className="ghost">See trends</Link> : null}
        </>
        )}
        </div>
      </section>

      {compact ? null : (
      <section className="card" style={{ padding: 16, display: "grid", gap: 18 }}>
        <p className="sec">Trends, last 8 weeks</p>
        {daily.map(trend)}
        {vices.length ? (
          <details>
            <summary style={{ minHeight: 44, display: "list-item", paddingTop: 10, fontSize: 17, fontWeight: 700, cursor: "pointer" }}>Vices</summary>
            <div style={{ display: "grid", gap: 18, paddingTop: 8 }}>{vices.map(trend)}</div>
          </details>
        ) : null}
        <p className="cap">Taller and greener is better. For cut-back habits, that means fewer yes days.</p>
      </section>
      )}
    </>
  );
}
