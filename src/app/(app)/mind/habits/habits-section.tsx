"use client";

import Link from "next/link";
import { IconCheck, IconChevron, IconX } from "@/components/icons";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { addDays, daysBetween, fmtDate, weekStartOf } from "@/lib/dates";

export type Habit = { id: string; name: string; kind: "build" | "cut"; line: string | null; source: "breathwork" | "journaling" | null; created_on: string; done: Record<string, boolean> };

const WEEKS = 8;
const TEAL = "#1d6a63";
const ASKED = "breathwork-asked";
const GOOD = { label: "Good", fg: "var(--good-text)", bg: "var(--tint-jade)" };
const MID = { label: "Average", fg: "var(--ember-text)", bg: "var(--tint-ember)" };
const BAD = { label: "Bad", fg: "var(--bad-text)", bg: "var(--tint-crimson)" };

/** Build habits count yes days out of days passed. Cut habits count no days out of days answered. */
function weekScore(h: Habit, start: string, today: string) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i)).filter((d) => d <= today);
  const answered = days.filter((d) => d in h.done);
  // A build habit left unanswered didn't happen: a week since the start with no answers counts as none.
  if (!answered.length && (h.kind === "cut" || start < weekStartOf(h.created_on) || !days.length)) return null;
  const yes = answered.filter((d) => h.done[d]).length;
  // Habits with older history (check-ins, the watch) count every day: only counting their yes days would read as perfect.
  const of = h.kind === "cut" ? answered.length : days.filter((d) => h.source || d >= h.created_on || d in h.done).length;
  const good = h.kind === "cut" ? answered.length - yes : yes;
  const ratio = good / of;
  return { yes, of, ratio, tone: ratio >= 0.7 ? GOOD : ratio >= 0.4 ? MID : BAD };
}

/** Habit trends. Logging happens once, in the evening check-in. compact is Today's card: the line and the last 7 days; Mind has 8 weeks. */
export function HabitsSection({ habits, today, compact = false }: { habits: Habit[]; today: string; compact?: boolean }) {
  const [picked, setPicked] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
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

  // One line a day, in turn: the habit's line holds one per row.
  const lines = habits.find((h) => h.line)?.line?.split("\n").filter(Boolean) ?? [];
  const line = lines[daysBetween("2026-12-27", today) % lines.length];
  const weeks = Array.from({ length: WEEKS }, (_, i) => addDays(weekStartOf(today), -7 * (WEEKS - 1 - i)));

  // The line shows at the top and has nothing to tick.
  const shownRows = habits.filter((h) => !h.line);
  const daily = shownRows.filter((h) => h.kind === "build");
  const vices = shownRows.filter((h) => h.kind === "cut");

  // Today's card: one square a day, a tick for a good day and a cross for a bad one.
  const week = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
  const weekRow = (h: Habit) => (
    <div key={h.id} className="habrow">
      <span className="habname">{h.name}</span>
      {week.map((d) => {
        // A habit to build that wasn't logged on a finished day didn't happen: a cross. Today stays open, and an unanswered vice stays blank.
        const missed = h.kind === "build" && !(d in h.done) && d < today && (!!h.source || d >= h.created_on);
        const good = d in h.done ? h.done[d] === (h.kind === "build") : missed ? false : null;
        return (
          <span key={d} role="img" aria-label={`${fmtDate(d)}: ${d in h.done ? (h.done[d] ? "yes" : "no") : missed ? "not logged" : "no answer"}`} className="habday"
            style={{ background: good == null ? "var(--track)" : good ? "var(--good-fill)" : "var(--bad-fill)" }}>
            {good == null ? null : good ? <IconCheck size={14} /> : <IconX size={12} />}
          </span>
        );
      })}
    </div>
  );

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
                  <button key={w} type="button" aria-label={`Week of ${fmtDate(w)}: ${s ? s.tone.label : "No data"}`} onClick={() => setPicked((p) => ({ ...p, [h.id]: w }))}
                    style={{ height: 48, padding: 0, border: 0, background: "transparent", display: "flex", alignItems: "flex-end", cursor: "pointer" }}>
                    <span style={{ display: "block", width: "100%", borderRadius: 4, height: s ? Math.max(10, Math.round(s.ratio * 48)) : 4, background: s ? s.tone.fg : "var(--line-strong)" }} />
                  </button>
                ))}
              </div>
              <span className="cap">Week of {fmtDate(shown.w)}: {shown.s ? `${shown.s.yes} of ${shown.s.of} days${h.kind === "cut" ? " yes" : ""}` : "nothing logged"}</span>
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

      {compact ? (
        <section className="card" aria-label="Habits" style={{ padding: 0, overflow: "hidden" }}>
          {line ? <div style={{ background: TEAL, color: "#fff", padding: "16px 16px 18px" }}>{lineText}</div> : null}
          <details className="habdrop">
            <summary><span className="sec" style={{ flex: 1 }}>Habits</span><span aria-hidden className="habchev"><IconChevron /></span></summary>
            <div style={{ padding: "0 16px 16px", display: "grid", gap: 12 }}>
            <div className="habrow">
              <span className="cap">Last 7 days</span>
              {week.map((d) => <span key={d} aria-hidden style={{ textAlign: "center", fontSize: 15, fontWeight: d === today ? 800 : 600, color: d === today ? "var(--navy)" : "var(--muted)" }}>{"SMTWTFS"[new Date(d + "T12:00:00Z").getUTCDay()]}</span>)}
            </div>
            {daily.map(weekRow)}
            {vices.length ? (
              <details>
                <summary style={{ minHeight: 48, display: "list-item", paddingTop: 10, fontSize: 17, fontWeight: 700, cursor: "pointer" }}>Vices</summary>
                <div style={{ display: "grid", gap: 12, paddingTop: 8 }}>{vices.map(weekRow)}</div>
              </details>
            ) : null}
            {error ? <p className="err">{error}</p> : null}
            <Link prefetch={false} href="/mind" className="ghost">See 8 weeks</Link>
          </div>
          </details>
        </section>
      ) : null}

      {compact ? null : (
      <section className="card" style={{ padding: 16, display: "grid", gap: 18 }}>
        <p className="sec">Habits, last 8 weeks</p>
        {daily.map(trend)}
        {vices.length ? (
          <details>
            <summary style={{ minHeight: 48, display: "list-item", paddingTop: 10, fontSize: 17, fontWeight: 700, cursor: "pointer" }}>Vices</summary>
            <div style={{ display: "grid", gap: 18, paddingTop: 8 }}>{vices.map(trend)}</div>
          </details>
        ) : null}
        {error ? <p className="err">{error}</p> : null}
        <p className="cap">Taller and greener is better. For cut-back habits, that means fewer yes days.</p>
      </section>
      )}
    </>
  );
}
