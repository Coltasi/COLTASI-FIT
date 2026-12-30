"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { addDays, daysBetween, fmtDay, fmtDate } from "@/lib/dates";
import { enqueue, flushMe } from "@/lib/offline/outbox";
import { useSync } from "@/lib/offline/use-sync";
import { STEP_GOAL } from "@/lib/rules";
import { stepTotalLine } from "@/lib/step-total";

const GOAL = STEP_GOAL;
const MAIN = [{ k: "1w", l: "1W", days: 7 }, { k: "1m", l: "1M", days: 31 }, { k: "3m", l: "3M", days: 91 }] as const;
const MORE = [{ k: "6m", l: "6M", days: 183 }, { k: "ytd", l: "YTD", days: null }, { k: "1y", l: "1Y", days: 365 }] as const;
type RangeKey = (typeof MAIN)[number]["k"] | (typeof MORE)[number]["k"];

const n0 = (v: number) => Math.round(v).toLocaleString("en-US");
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
/** Steps colours: blue at or over 10k, orange under. */
const col = (v: number) => (v >= GOAL ? "var(--kingfisher)" : "var(--ember)");
const txt = (v: number) => (v >= GOAL ? "var(--kingfisher-text)" : "var(--ember-text)");

/**
 * Steps page: the picked day (today by default) as the hero with a bar to 10k and a one-row input,
 * then the chart. Tap a daily bar to pick that day and edit it. Longer ranges show weekly averages.
 */
export function StepsScreen({ data, today, initialDay }: { data: { day: string; steps: number }[]; today: string; initialDay: string }) {
  const queued = useSync().items;
  // Entries made here and not yet in the page's data: null means deleted.
  const [mine, setMine] = useState<Record<string, number | null>>({});
  const byDay = new Map(data.map((r) => [r.day, r.steps]));
  const put = (d: string, v: number | null) => { if (v == null) byDay.delete(d); else byDay.set(d, v); };
  for (const { op } of queued) {
    if (op.a === "steps") put(op.day, op.steps);
    if (op.a === "stepsDelete") put(op.day, null);
  }
  for (const [d, v] of Object.entries(mine)) put(d, v);
  const rows = [...byDay].map(([d, steps]) => ({ day: d, steps }));
  const [day, setDay] = useState(initialDay);
  const [range, setRange] = useState<RangeKey>("1w");
  const [more, setMore] = useState(false);
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cur = byDay.get(day) ?? null;
  const isToday = day === today;
  const editable = day >= addDays(today, -60);
  const left = GOAL - (cur ?? 0);

  // Chart: daily bars up to 1M (today included, so it can be tapped), weekly averages beyond.
  const all = [...MAIN, ...MORE];
  const r = all.find((x) => x.k === range)!;
  const from = range === "ytd" ? `${today.slice(0, 4)}-01-01` : addDays(today, -((r.days ?? 365) - 1));
  const len = daysBetween(from, today) + 1;
  const weekly = len > 31;
  const bars: { key: string; v: number | null; daily: boolean }[] = [];
  if (!weekly) {
    for (let i = 0; i < len; i++) { const d = addDays(from, i); bars.push({ key: d, v: byDay.get(d) ?? null, daily: true }); }
  } else {
    for (let s = from; s <= today; s = addDays(s, 7)) {
      const wk = Array.from({ length: 7 }, (_, i) => addDays(s, i)).filter((d) => d <= today).map((d) => byDay.get(d)).filter((v): v is number => v != null);
      bars.push({ key: s, v: mean(wk), daily: false });
    }
  }
  const top = Math.max(GOAL, ...bars.map((b) => b.v ?? 0)) * 1.08;
  // Summary uses finished days only: today is still filling in.
  const done = rows.filter((x) => x.day >= from && x.day < today);
  const avg = mean(done.map((x) => x.steps));
  const hits = done.filter((x) => x.steps >= GOAL).length;
  // Total counts every logged day in the range, today's steps so far included.
  const total = rows.filter((x) => x.day >= from && x.day <= today).reduce((t, x) => t + x.steps, 0);
  const [pickedWeek, setPickedWeek] = useState<string | null>(null);
  const week = pickedWeek ? bars.find((b) => b.key === pickedWeek) : null;

  const store = async (v: number | null) => {
    setPending(true);
    setError(null);
    try {
      await enqueue(v == null ? { a: "stepsDelete", day } : { a: "steps", day, steps: v });
      setMine((m) => ({ ...m, [day]: v }));
      if (await flushMe()) router.refresh();
    } catch {
      setError("This phone couldn't store that. Try again.");
    }
    setPending(false);
  };
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const v = Number(new FormData(e.currentTarget).get("steps"));
    if (!Number.isInteger(v) || v < 0 || v > 200000) { setError("Steps should be a whole number up to 200,000."); return; }
    void store(v);
  };

  const pickRange = (k: RangeKey) => { setRange(k); setPickedWeek(null); };

  return (
    <>
      <section className="card" style={{ padding: "16px 18px 18px", display: "grid", gap: 14 }} aria-label="Steps for the picked day">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12 }}>
          <span style={{ fontSize: 17, fontWeight: 700, color: "var(--muted)" }}>{isToday ? "Today" : fmtDay(day)}</span>
          {cur != null ? <span style={{ fontSize: 17, fontWeight: 700, color: txt(cur) }}>{left > 0 ? `${n0(left)} to go` : "10k hit"}</span> : null}
        </div>
        <div className="num" style={{ fontSize: 46, fontWeight: 800, lineHeight: 1 }}>{cur != null ? n0(cur) : "–"}</div>
        <div style={{ height: 14, borderRadius: 999, background: "var(--track)", overflow: "hidden" }}>
          <div style={{ height: "100%", width: `${Math.min(100, ((cur ?? 0) / GOAL) * 100)}%`, background: col(cur ?? 0), borderRadius: 999 }} />
        </div>
        {editable ? (
          <form key={`${day}:${cur ?? ""}`} onSubmit={submit} style={{ display: "flex", gap: 8 }}>
            <input name="steps" className="fld" type="number" inputMode="numeric" min={0} max={200000} step={1} required
              aria-label={`Steps for ${isToday ? "today" : fmtDay(day)}`} placeholder={isToday ? "Steps today" : "Steps"} defaultValue={cur ?? ""}
              style={{ flex: 1, minWidth: 0, height: 52, fontSize: 18 }} />
            <button type="submit" className="btn" disabled={pending} style={{ width: "auto", height: 52, padding: "0 22px", fontSize: 17, boxShadow: "none" }}>
              {pending ? "Saving…" : "Save"}
            </button>
          </form>
        ) : <p style={{ fontSize: 16, color: "var(--muted)" }}>Days older than 60 days can&apos;t be changed.</p>}
        {error ? <p className="err">{error}</p> : null}
        {!isToday ? (
          <div style={{ display: "grid", gridAutoFlow: "column", gridAutoColumns: "minmax(0,1fr)", gap: 8 }}>
            <button type="button" className="btn2" onClick={() => setDay(today)} style={{ width: "100%", height: 48, borderRadius: 12, fontSize: 16, color: "var(--navy)" }}>Back to today</button>
            {cur != null && editable ? (
              <button type="button" className="btn2" disabled={pending} onClick={() => void store(null)} style={{ width: "100%", height: 48, borderRadius: 12, fontSize: 16, color: "var(--bad-text)" }}>Delete entry</button>
            ) : null}
          </div>
        ) : null}
      </section>

      <section className="card" style={{ padding: "16px 18px", display: "grid", gap: 14 }} aria-label="Steps over time">
        <div role="group" aria-label="Time range" style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0,1fr))", gap: 6 }}>
          {MAIN.map((x) => (
            <button key={x.k} type="button" aria-pressed={range === x.k} onClick={() => { pickRange(x.k); setMore(false); }} className="pill"
              style={{ padding: 0, minWidth: 0, height: 48, fontSize: 16, ...(range === x.k ? { background: "var(--rust)", borderColor: "var(--rust)", color: "#fff", fontWeight: 800 } : {}) }}>{x.l}</button>
          ))}
          <button type="button" aria-expanded={more} onClick={() => setMore((m) => !m)} className="pill"
            style={{ padding: 0, minWidth: 0, height: 48, fontSize: 16, ...(MORE.some((x) => x.k === range) ? { background: "var(--rust)", borderColor: "var(--rust)", color: "#fff", fontWeight: 800 } : {}) }}>
            {MORE.find((x) => x.k === range)?.l ?? "More"}
          </button>
        </div>
        {more ? (
          <div role="group" aria-label="Longer ranges" style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0,1fr))", gap: 6 }}>
            {MORE.map((x) => (
              <button key={x.k} type="button" aria-pressed={range === x.k} onClick={() => { pickRange(x.k); setMore(false); }} className="pill"
                style={{ padding: 0, minWidth: 0, height: 48, fontSize: 16, ...(range === x.k ? { background: "var(--rust)", borderColor: "var(--rust)", color: "#fff", fontWeight: 800 } : {}) }}>{x.l}</button>
            ))}
          </div>
        ) : null}

        {week ? (
          <p aria-live="polite" style={{ fontSize: 17, fontWeight: 700 }}>
            Week of {fmtDate(week.key)}: <span style={{ color: week.v == null ? undefined : txt(week.v) }}>{week.v == null ? "nothing logged" : `${n0(week.v)} avg`}</span>
          </p>
        ) : null}

        <div style={{ position: "relative", height: 150 }} role="group"
          aria-label={`Steps ${weekly ? "per week on average" : "per day"} since ${fmtDate(from)}. Dashed line is 10,000. Blue hit it, orange didn't.`}>
          <div style={{ position: "absolute", left: 0, right: 0, bottom: `${(GOAL / top) * 100}%`, borderTop: "2px dashed var(--mist)" }} />
          <div style={{ display: "grid", gridTemplateColumns: `repeat(${bars.length}, minmax(0,1fr))`, gap: bars.length > 20 ? 3 : 8, alignItems: "end", height: "100%" }}>
            {bars.map((b) => {
              const on = b.daily ? b.key === day : b.key === pickedWeek;
              return (
                <button key={b.key} type="button" aria-pressed={on}
                  onClick={() => (b.daily ? (setDay(b.key), setPickedWeek(null)) : setPickedWeek(on ? null : b.key))}
                  aria-label={`${b.daily ? fmtDay(b.key) : `Week of ${fmtDate(b.key)}`}: ${b.v == null ? "nothing logged" : n0(b.v)}`}
                  style={{ height: "100%", padding: 0, border: 0, background: "none", cursor: "pointer", display: "flex", alignItems: "flex-end", minWidth: 0 }}>
                  <span style={{ display: "block", width: "100%", height: b.v ? `${Math.max(4, (b.v / top) * 100)}%` : 4, borderRadius: bars.length > 20 ? 3 : 8,
                    outline: on ? "3px solid var(--navy)" : "none", outlineOffset: 2,
                    background: b.v == null ? "var(--line-soft)" : col(b.v) }} />
                </button>
              );
            })}
          </div>
        </div>
        {range === "1w" ? (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(7, minmax(0,1fr))", gap: 8, textAlign: "center", fontSize: 15, fontWeight: 700, color: "var(--muted)" }}>
            {bars.map((b) => <span key={b.key}>{"SMTWTFS"[new Date(b.key + "T12:00:00Z").getUTCDay()]}</span>)}
          </div>
        ) : null}

        {avg == null ? <p style={{ fontSize: 17, fontWeight: 700 }}>Nothing logged in this range yet.</p> : (
          <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", fontSize: 17, fontWeight: 700, lineHeight: 1.4 }}>
            <span>Avg <span style={{ color: txt(avg) }}>{n0(avg)}</span> a day</span>
            <span>{hits} of {done.length} days at 10k</span>
          </div>
        )}
        {total > 0 ? <p style={{ fontSize: 17, fontWeight: 700, margin: 0 }}>Total {stepTotalLine(total)} steps</p> : null}
      </section>
    </>
  );
}
