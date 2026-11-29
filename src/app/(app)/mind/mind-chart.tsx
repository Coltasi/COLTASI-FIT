"use client";

import { useState } from "react";
import { addDays, daysBetween, fmtShort } from "@/lib/dates";

export type MindDay = { day: string; mood: number; energy: number; anxiety: number };
type Key = "mood" | "energy" | "anxiety";

const RANGES = [{ k: "1w", l: "1W", days: 7 }, { k: "1m", l: "1M", days: 31 }, { k: "3m", l: "3M", days: 91 }, { k: "6m", l: "6M", days: 183 }, { k: "ytd", l: "YTD", days: null }, { k: "1y", l: "1Y", days: 365 }] as const;
type RangeKey = (typeof RANGES)[number]["k"];
const TABS: { k: Key; l: string }[] = [{ k: "mood", l: "Mood" }, { k: "energy", l: "Energy" }, { k: "anxiety", l: "Anxiety" }];

/** Green when the day was good: mood and energy 6 or more, anxiety 4 or less. */
const good = (k: Key, v: number) => (k === "anxiety" ? v <= 4 : v >= 6);
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const r1 = (v: number) => String(Math.round(v * 10) / 10);

/**
 * Mind trend: mood, energy or anxiety over the same 1W–1Y ranges as Progress.
 * Daily bars up to 1M, weekly averages beyond. Green is a good day, red isn't. Scale is always 1–10.
 */
export function MindChart({ data, today }: { data: MindDay[]; today: string }) {
  const [tab, setTab] = useState<Key>("mood");
  const [range, setRange] = useState<RangeKey>("1m");
  const r = RANGES.find((x) => x.k === range)!;
  const from = range === "ytd" ? `${today.slice(0, 4)}-01-01` : addDays(today, -((r.days ?? 365) - 1));
  const len = daysBetween(from, today) + 1;
  const rows = data.filter((d) => d.day >= from && d.day <= today);
  const prev = data.filter((d) => d.day >= addDays(from, -len) && d.day < from);
  const avg = mean(rows.map((d) => d[tab]));
  const avgPrev = mean(prev.map((d) => d[tab]));
  const byDay = new Map(rows.map((d) => [d.day, d[tab]]));
  const weekly = len > 31;
  const bars: { key: string; v: number | null }[] = [];
  if (!weekly) for (let i = 0; i < len; i++) { const day = addDays(from, i); bars.push({ key: day, v: byDay.get(day) ?? null }); }
  else for (let s = from; s <= today; s = addDays(s, 7)) {
    bars.push({ key: s, v: mean(Array.from({ length: 7 }, (_, i) => byDay.get(addDays(s, i))).filter((v): v is number => v != null)) });
  }
  const label = TABS.find((t) => t.k === tab)!.l;

  return (
    <section className="card" style={{ padding: "16px 18px", display: "grid", gap: 16 }} aria-label="Mind trend">
      <p className="sec">Trend</p>
      <div className="segc" role="tablist" aria-label="Show" style={{ gridTemplateColumns: "repeat(3, minmax(0,1fr))" }}>
        {TABS.map((t) => (
          <button key={t.k} type="button" role="tab" aria-selected={tab === t.k} className={tab === t.k ? "on" : ""} onClick={() => setTab(t.k)} style={{ height: 44, fontSize: 16 }}>{t.l}</button>
        ))}
      </div>
      <div role="group" aria-label="Time range" style={{ display: "grid", gridTemplateColumns: `repeat(${RANGES.length}, minmax(0,1fr))`, gap: 6 }}>
        {RANGES.map((x) => (
          <button key={x.k} type="button" aria-pressed={range === x.k} onClick={() => setRange(x.k)}
            className="pill" style={{ padding: 0, minWidth: 0, ...(range === x.k ? { background: "var(--rust)", borderColor: "var(--rust)", color: "#fff", fontWeight: 800 } : {}) }}>{x.l}</button>
        ))}
      </div>

      {rows.length ? (
        <>
          <div className="stat">
            <b style={{ color: avg == null ? undefined : good(tab, avg) ? "var(--jade)" : "var(--crimson)" }}>{avg == null ? "–" : `${r1(avg)} / 10`}</b>
            <span>avg {label.toLowerCase()}{avg != null && avgPrev != null ? `, ${avg >= avgPrev ? "up" : "down"} from ${r1(avgPrev)}` : ""}</span>
          </div>
          <div style={{ position: "relative", height: 110 }} role="img" aria-label={`${label} ${weekly ? "per week on average" : "per day"} since ${fmtShort(from)}, out of 10. Green is a good day, red isn't.`}>
            <div style={{ display: "grid", gridTemplateColumns: `repeat(${bars.length}, minmax(0,1fr))`, gap: bars.length > 20 ? 3 : 6, alignItems: "end", height: "100%" }}>
              {bars.map((b) => (
                <div key={b.key} style={{ height: b.v ? `${Math.max(6, b.v * 10)}%` : 3, borderRadius: 3, background: b.v == null ? "var(--line-soft)" : good(tab, b.v) ? "var(--jade)" : "var(--crimson)" }} />
              ))}
            </div>
          </div>
          <p className="cap">{fmtShort(from)} to {fmtShort(today)}{weekly ? ", one bar per week" : ""}. Out of 10.</p>
        </>
      ) : (
        <div style={{ background: "var(--field)", borderRadius: 12, padding: "22px 16px", textAlign: "center", display: "grid", gap: 6 }}>
          <p style={{ fontSize: 17, fontWeight: 700 }}>Your trend starts here</p>
          <p className="cap">Check in each day and this fills in.</p>
        </div>
      )}
    </section>
  );
}
