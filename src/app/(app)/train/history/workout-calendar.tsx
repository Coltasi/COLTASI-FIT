"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";
import { useState, useTransition } from "react";
import { addDays, fmtLong, fmtShort } from "@/lib/dates";
import { Sheet } from "@/components/sheet";
import { isPlanned, type SkipDayReason } from "@/lib/skip-day";
import { SkipDayButton } from "../skip-day";
import { startCustom, startSession } from "../actions";
import { enqueue, flushMe } from "@/lib/offline/outbox";

export type CalSession = { id: string; date: string; kind: string; title: string };
/** A day off from Rest or skip. Real skips show red; rest days and other sports only when tapped. */
export type CalSkip = { date: string; reason: SkipDayReason; title: string; note: string | null };

const KIND: Record<string, { label: string; color: string }> = {
  split: { label: "Split", color: "var(--kingfisher)" },
  kettlebell: { label: "Kettlebell", color: "var(--navy-fill)" },
  custom: { label: "Custom", color: "var(--ember)" },
};
const DOW = ["S", "M", "T", "W", "T", "F", "S"];
const monthName = (y: number, m: number) => new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(y, m, 15)));
const iso = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d, 12)).toISOString().slice(0, 10);

/** Month grid of finished workouts, coloured by kind, with skipped days in red. Tap any day up to today to edit it. */
export function WorkoutCalendar({ sessions, skips = [], days = [], today, bare = false }: { sessions: CalSession[]; skips?: CalSkip[]; days?: { id: string; name: string }[]; today: string; bare?: boolean }) {
  const router = useRouter();
  const [ty, tm] = [Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1];
  const [ym, setYm] = useState({ y: ty, m: tm });
  const [picked, setPicked] = useState<string | null>(null);
  const byDate = new Map<string, CalSession[]>();
  for (const s of sessions) byDate.set(s.date, [...(byDate.get(s.date) ?? []), s]);
  const skipByDate = new Map(skips.map((k) => [k.date, k]));

  const first = iso(ym.y, ym.m, 1);
  const lead = new Date(first + "T12:00:00Z").getUTCDay(); // Sun = 0
  const daysIn = new Date(Date.UTC(ym.y, ym.m + 1, 0)).getUTCDate();
  const cells: (string | null)[] = [...Array(lead).fill(null), ...Array.from({ length: daysIn }, (_, i) => iso(ym.y, ym.m, i + 1))];
  while (cells.length % 7) cells.push(null);

  const inMonth = sessions.filter((s) => s.date.startsWith(first.slice(0, 7)));
  const trainedDays = new Set(inMonth.map((s) => s.date)).size;
  // Current streak of weeks with at least one workout, ending this week.
  const weeks = new Set(sessions.map((s) => { const d = new Date(s.date + "T12:00:00Z"); return addDays(s.date, -d.getUTCDay()); }));
  let streak = 0;
  for (let wk = addDays(today, -new Date(today + "T12:00:00Z").getUTCDay()); weeks.has(wk); wk = addDays(wk, -7)) streak++;

  const earliest = sessions.map((s) => s.date).sort()[0] ?? today;
  const canBack = first > earliest.slice(0, 7) + "-01";
  const canFwd = ym.y < ty || (ym.y === ty && ym.m < tm);
  const move = (n: number) => { setPicked(null); setYm(({ y, m }) => { const d = new Date(Date.UTC(y, m + n, 1)); return { y: d.getUTCFullYear(), m: d.getUTCMonth() }; }); };
  const pickedSessions = picked ? byDate.get(picked) ?? [] : [];
  // A day with a workout counts as trained, even if it was marked skipped first.
  const pickedSkip = picked && !pickedSessions.length ? skipByDate.get(picked) ?? null : null;
  const [logOpen, setLogOpen] = useState(false);
  const [busy, startT] = useTransition();

  const navBtn = (on: boolean) => ({ width: 44, height: 44, borderRadius: 12, border: "1px solid var(--line-strong)", background: "var(--surface)", color: on ? "var(--navy)" : "var(--mist)", cursor: on ? "pointer" : "default", fontSize: 16, fontWeight: 700, fontFamily: "inherit", padding: 0 } as const);

  return (
    <div className={bare ? undefined : "card"} style={{ padding: bare ? 0 : "18px 18px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div>
          <p className="ln">{monthName(ym.y, ym.m)}</p>
          <p className="cap">
            {trainedDays} {trainedDays === 1 ? "day" : "days"} trained{streak > 1 && ym.y === ty && ym.m === tm ? ` · ${streak}-week streak` : ""}
          </p>
        </div>
        <div style={{ display: "flex", gap: 6 }}>
          <button type="button" aria-label="Previous month" disabled={!canBack} onClick={() => move(-1)} style={navBtn(canBack)}>‹</button>
          <button type="button" aria-label="Next month" disabled={!canFwd} onClick={() => move(1)} style={navBtn(canFwd)}>›</button>
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(7, minmax(0,1fr))", gap: 4, marginTop: 10 }}>
        {DOW.map((d, i) => <p key={i} className="cap" style={{ textAlign: "center" }}>{d}</p>)}
        {cells.map((d, i) => {
          if (!d) return <span key={`e${i}`} />;
          const ss = byDate.get(d) ?? [];
          const isToday = d === today;
          const future = d > today;
          const fill = ss.length ? KIND[ss[0].kind]?.color ?? "var(--kingfisher)" : null;
          const off = !ss.length ? skipByDate.get(d) : undefined;
          const skip = off && !isPlanned(off.reason) ? off : undefined;
          const sel = picked === d;
          return (
            <button key={d} type="button" disabled={future} aria-pressed={sel} onClick={() => setPicked(sel ? null : d)}
              aria-label={`${fmtShort(d)}${ss.length ? `: ${ss.map((s) => s.title).join(", ")}` : off ? `: ${off.title}` : ""}`}
              style={{
                aspectRatio: "1", borderRadius: 8, padding: 0, fontFamily: "inherit", fontSize: 15, fontWeight: isToday ? 800 : 600,
                border: sel ? "2px solid var(--navy)" : isToday ? "2px solid var(--rust)" : skip ? "1px solid var(--crimson)" : "1px solid transparent",
                background: fill ?? (skip ? "var(--tint-crimson)" : future ? "transparent" : "var(--line-soft)"),
                color: fill ? "#fff" : skip ? "var(--crimson)" : future ? "var(--mist)" : "var(--muted)", cursor: future ? "default" : "pointer", position: "relative",
              }}>
              {Number(d.slice(8))}
              {ss.length > 1 ? <span aria-hidden style={{ position: "absolute", top: 3, right: 3, width: 5, height: 5, borderRadius: "50%", background: KIND[ss[1].kind]?.color ?? "#fff", border: "1px solid #fff" }} /> : null}
            </button>
          );
        })}
      </div>

      {picked ? (
        <div key={picked} style={{ marginTop: 12, paddingTop: 12, borderTop: "1px solid var(--line)", display: "flex", flexDirection: "column", gap: 8 }}>
          <p style={{ fontSize: 16, fontWeight: 700 }}>{fmtLong(picked)}</p>
          {pickedSessions.map((s) => (
            <Link prefetch={false} key={s.id} href={`/train/session/${s.id}`} className="ghost" style={{ justifyContent: "space-between", gap: 10, padding: "0 16px", height: "auto", minHeight: 52, textDecoration: "none" }}>
              <span style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                <span aria-hidden style={{ width: 10, height: 10, borderRadius: "50%", background: KIND[s.kind]?.color ?? "var(--kingfisher)", flexShrink: 0 }} />
                <span style={{ fontWeight: 700 }}>{s.title}</span>
              </span>
              <span style={{ color: "var(--ember-text)", fontWeight: 700, whiteSpace: "nowrap" }}>View or edit ›</span>
            </Link>
          ))}
          {pickedSkip ? (
            <div style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
              <span aria-hidden style={{ width: 10, height: 10, borderRadius: "50%", background: isPlanned(pickedSkip.reason) ? "var(--mist)" : "var(--crimson)", marginTop: 6, flexShrink: 0 }} />
              <div style={{ minWidth: 0 }}>
                <p style={{ fontSize: 16, fontWeight: 700 }}>{pickedSkip.title}</p>
                {pickedSkip.note ? <p className="cap" style={{ marginTop: 2, lineHeight: 1.45 }}>{pickedSkip.note}</p> : null}
              </div>
            </div>
          ) : !pickedSessions.length ? <p className="cap">Nothing logged.</p> : null}
          {/* Full-width buttons, stacked: they stay even with large text on the phone. */}
          <button type="button" className="ghost" onClick={() => setLogOpen(true)}>{pickedSessions.length ? "Add a workout" : "Log a workout"}</button>
          {!pickedSessions.length ? (
            <div style={{ display: "grid", gridTemplateColumns: pickedSkip ? "repeat(2, minmax(0, 1fr))" : "minmax(0, 1fr)", gap: 8 }}>
              <SkipDayButton dayId={null} dayName={null} date={picked} className="ghost"
                label={pickedSkip ? "Change" : "Rest, sport or skip"} initial={pickedSkip ? { reason: pickedSkip.reason, note: pickedSkip.note } : undefined} />
              {pickedSkip ? <button type="button" className="ghost" style={{ color: "var(--crimson)" }} disabled={busy} onClick={() => startT(async () => { await enqueue({ a: "undoSkipDay", date: picked }); if (await flushMe()) router.refresh(); })}>{busy ? "Removing…" : "Remove"}</button> : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {logOpen && picked ? (
        <Sheet title={`Log a workout · ${fmtShort(picked)}`} onClose={() => setLogOpen(false)}>
          <p style={{ fontSize: 16, lineHeight: 1.45, color: "var(--muted)" }}>It opens with the usual lifts so you can fill in what you did, and it&apos;s saved under {fmtShort(picked)}.</p>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 8 }}>
            {days.map((d) => (
              <form key={d.id} action={startSession}>
                <input type="hidden" name="day_id" value={d.id} />
                <input type="hidden" name="quick" value="1" />
                <input type="hidden" name="date" value={picked} />
                <button type="submit" className="ghost">{d.name}</button>
              </form>
            ))}
            <form action={startCustom}>
              <input type="hidden" name="date" value={picked} />
              <button type="submit" className="ghost">Custom</button>
            </form>
          </div>
        </Sheet>
      ) : null}

      <div className="cap" style={{ display: "flex", flexWrap: "wrap", columnGap: 14, rowGap: 4, marginTop: 12 }}>
        {[...Object.values(KIND), { label: "Skipped", color: "var(--crimson)" }].map((k) => (
          <span key={k.label} style={{ display: "flex", alignItems: "center", gap: 5 }}><span style={{ width: 8, height: 8, borderRadius: 2, background: k.color }} />{k.label}</span>
        ))}
      </div>
    </div>
  );
}
