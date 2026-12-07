"use client";

import { useEffect, useState, type ReactNode } from "react";
import { stepTotalLine } from "@/lib/step-total";
import { addDays, daysBetween, fmtDay, fmtShort } from "@/lib/dates";

/** One logged day. `target` is that day's goal (food: calories, which is maintenance on a break day). */
export type HabitDay = { day: string; value: number; target?: number | null; protein?: number };
/** Garmin's sleep stages for a night (filed under night_of, like sleep), in hours. */
export type SleepStages = { day: string; deep: number; rem: number; light: number; awake: number; score: number | null };
export type HabitKey = "sleep" | "steps" | "food";

const RANGES = [{ k: "1w", l: "1W", days: 7 }, { k: "1m", l: "1M", days: 31 }, { k: "3m", l: "3M", days: 91 }, { k: "6m", l: "6M", days: 183 }, { k: "ytd", l: "YTD", days: null }, { k: "1y", l: "1Y", days: 365 }] as const;
type RangeKey = (typeof RANGES)[number]["k"];
const TABS: { k: HabitKey; l: string }[] = [{ k: "sleep", l: "Sleep" }, { k: "steps", l: "Steps" }, { k: "food", l: "Food" }];
const STORE_KEY = "coltasi.habits.tab";
const SLEEP_H = 7, STEPS = 10000;
/** Hit / missed colours. Steps use brand blue (10k+) and orange (under); sleep and food stay green / red. */
const toneFor = (k: HabitKey) => (k === "steps" ? { good: "var(--kingfisher)", bad: "var(--ember)", goodText: "var(--kingfisher-text)", badText: "var(--ember-text)" } : { good: "var(--jade)", bad: "var(--crimson)", goodText: "var(--jade)", badText: "var(--crimson)" });

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const n0 = (v: number) => Math.round(v).toLocaleString("en-US");
const h1 = (v: number) => `${Math.round(v * 10) / 10} h`;

/** Whether a day hit its goal: sleep 7 h+, steps 10,000+, food at or under that day's calorie target. */
function hit(k: HabitKey, d: { value: number; target?: number | null }): boolean | null {
  if (k === "sleep") return d.value >= SLEEP_H;
  if (k === "steps") return d.value >= STEPS;
  return d.target ? d.value <= d.target * 1.05 : null;
}

/**
 * Progress → Body: one chart for sleep, steps and food, with the same 1W–1Y ranges as the body comp Trend.
 * Up to 1M it's one bar per day; longer ranges show weekly averages so the bars stay readable.
 * Green bars hit the goal, red ones didn't. Today is left out (steps and food are still filling in).
 */
export function HabitsChart({ data, stages = [], lastDay, kcalTarget, proteinTarget, initialTab, only }: {
  data: Record<HabitKey, HabitDay[]>; stages?: SleepStages[]; lastDay: string; kcalTarget: number | null; proteinTarget: number | null;
  /** Open on this tab (e.g. from the Steps row) instead of the last one used. */
  initialTab?: HabitKey;
  /** Show just this one habit, with no tab switcher (the Steps page). */
  only?: HabitKey;
}) {
  const [tab, setTab] = useState<HabitKey>(only ?? initialTab ?? "sleep");
  const [range, setRangeState] = useState<RangeKey>("1m");
  const [sel, setSel] = useState<string | null>(null);
  const setRange = (k: RangeKey) => { setRangeState(k); setSel(null); };
  useEffect(() => {
    if (only || initialTab) return;
    try {
      const s = localStorage.getItem(STORE_KEY);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- restoring a per-device preference after hydration
      if (s === "sleep" || s === "steps" || s === "food") setTab(s);
    } catch { /* storage unavailable */ }
  }, [only, initialTab]);
  const pickTab = (k: HabitKey) => { setTab(k); setSel(null); try { localStorage.setItem(STORE_KEY, k); } catch { /* ignore */ } };

  const r = RANGES.find((x) => x.k === range)!;
  const from = range === "ytd" ? `${lastDay.slice(0, 4)}-01-01` : addDays(lastDay, -((r.days ?? 365) - 1));
  const len = daysBetween(from, lastDay) + 1;
  const all = data[tab];
  const rows = all.filter((d) => d.day >= from && d.day <= lastDay);
  const prev = all.filter((d) => d.day >= addDays(from, -len) && d.day < from);
  const avg = mean(rows.map((d) => d.value));
  const avgPrev = mean(prev.map((d) => d.value));
  const scored = rows.map((d) => hit(tab, d)).filter((x): x is boolean => x != null);
  const hits = scored.filter(Boolean).length;

  // Bars: daily up to 1M, weekly averages beyond. A weekly bar is green when most of its days hit.
  const byDay = new Map(rows.map((d) => [d.day, d]));
  const weekly = len > 31;
  const bars: { key: string; v: number | null; ok: boolean | null }[] = [];
  if (!weekly) {
    for (let i = 0; i < len; i++) { const day = addDays(from, i); const d = byDay.get(day); bars.push({ key: day, v: d?.value ?? null, ok: d ? hit(tab, d) : null }); }
  } else {
    for (let s = from; s <= lastDay; s = addDays(s, 7)) {
      const wk = Array.from({ length: 7 }, (_, i) => byDay.get(addDays(s, i))).filter((d): d is HabitDay => !!d && d.day <= lastDay);
      const oks = wk.map((d) => hit(tab, d)).filter((x): x is boolean => x != null);
      bars.push({ key: s, v: mean(wk.map((d) => d.value)), ok: oks.length ? oks.filter(Boolean).length >= oks.length / 2 : null });
    }
  }
  const line = tab === "sleep" ? SLEEP_H : tab === "steps" ? STEPS : kcalTarget;
  const top = Math.max(line ?? 0, ...rows.map((d) => d.value), tab === "sleep" ? 9 : 0) * 1.08 || 1;

  const tone = toneFor(tab);
  const picked = sel ? bars.find((b) => b.key === sel) ?? null : null;
  const fmt = (v: number) => (tab === "sleep" ? h1(v) : n0(v));
  const avgProtein = tab === "food" ? mean(rows.map((d) => d.protein ?? 0)) : null;
  const goalText = tab === "sleep" ? `nights at ${SLEEP_H} h or more` : tab === "steps" ? "days at 10,000 or more" : "days on calorie target";
  const avgLabel = tab === "sleep" ? "avg per night" : tab === "steps" ? "avg steps a day" : `avg kcal${kcalTarget ? ` / ${n0(kcalTarget)}` : ""}`;
  const avgGood = avg == null ? null : tab === "food" ? (kcalTarget ? avg <= kcalTarget * 1.05 : null) : hit(tab, { value: avg });
  const lineText = tab === "sleep" ? `${SLEEP_H} hours` : tab === "steps" ? "10,000 steps" : "your calorie target";

  return (
    <section className="card" style={{ padding: "16px 18px", display: "grid", gap: 16 }} aria-label="Sleep, steps and food">
      <p className="sec">{only === "steps" ? "Steps over time" : "Daily habits"}</p>

      {only ? null : <div className="segc" role="tablist" aria-label="Show" style={{ gridTemplateColumns: "repeat(3, minmax(0,1fr))" }}>
        {TABS.map((t) => (
          <button key={t.k} type="button" role="tab" aria-selected={tab === t.k} className={tab === t.k ? "on" : ""} onClick={() => pickTab(t.k)} style={{ height: 44, fontSize: 16 }}>{t.l}</button>
        ))}
      </div>}

      <div role="group" aria-label="Time range" style={{ display: "grid", gridTemplateColumns: `repeat(${RANGES.length}, minmax(0,1fr))`, gap: 6 }}>
        {RANGES.map((x) => (
          <button key={x.k} type="button" aria-pressed={range === x.k} onClick={() => setRange(x.k)}
            className="pill" style={{ padding: 0, minWidth: 0, ...(range === x.k ? { background: "var(--rust)", borderColor: "var(--rust)", color: "#fff", fontWeight: 800 } : {}) }}>{x.l}</button>
        ))}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        <div className="stat">
          <b style={{ color: avgGood == null ? undefined : avgGood ? tone.goodText : tone.badText }}>{avg == null ? "–" : fmt(avg)}</b>
          <span>{avgLabel}{avg != null && avgPrev != null ? `, ${avg >= avgPrev ? "up" : "down"} from ${fmt(avgPrev)}` : ""}</span>
        </div>
        {tab === "food" ? (
          <div className="stat">
            <b style={{ color: avgProtein == null || !proteinTarget ? undefined : avgProtein >= proteinTarget * 0.95 ? "var(--jade)" : "var(--crimson)" }}>{avgProtein == null ? "–" : `${Math.round(avgProtein)} g`}</b>
            <span>avg protein{proteinTarget ? ` / ${proteinTarget} g` : ""}</span>
          </div>
        ) : (
          <div className="stat">
            <b>{scored.length ? `${hits} of ${scored.length}` : "–"}</b>
            <span>{goalText}</span>
          </div>
        )}
      </div>
      {tab === "steps" && rows.length ? <p style={{ fontSize: 17, fontWeight: 600, color: "var(--muted)", margin: 0 }}>{stepTotalLine(rows.reduce((t, d) => t + d.value, 0))}</p> : null}
      {tab === "food" && scored.length ? <p style={{ fontSize: 16, fontWeight: 600 }}>{hits} of {scored.length} {goalText}</p> : null}

      {rows.length ? (
        <p aria-live="polite" style={{ fontSize: 17, fontWeight: 600, minHeight: 24, color: picked ? "var(--navy)" : "var(--muted)" }}>
          {picked
            ? <>{weekly ? `Week of ${fmtShort(picked.key)}` : fmtDay(picked.key)}: <b style={{ fontWeight: 800, color: picked.v == null || picked.ok == null ? undefined : picked.ok ? tone.goodText : tone.badText }}>{picked.v == null ? "nothing logged" : `${fmt(picked.v)}${tab === "steps" ? " steps" : tab === "food" ? " kcal" : ""}${weekly && picked.v != null ? " avg" : ""}`}</b></>
            : "Tap a bar to see that day"}
        </p>
      ) : null}
      {rows.length ? (
        <div style={{ position: "relative", height: 96 }} role="group"
          aria-label={`${TABS.find((t) => t.k === tab)!.l} ${weekly ? "per week on average" : "per day"} since ${fmtShort(from)}. Dashed line is ${lineText}. ${tab === "steps" ? "Blue hit it, orange didn't." : "Green hit it, red didn't."}`}>
          {line ? <div style={{ position: "absolute", left: 0, right: 0, bottom: `${(line / top) * 100}%`, borderTop: "1.5px dashed var(--mist)" }} /> : null}
          <div style={{ display: "grid", gridTemplateColumns: `repeat(${bars.length}, minmax(0,1fr))`, gap: bars.length > 20 ? 3 : 6, alignItems: "end", height: "100%" }}>
            {bars.map((b) => (
              <button key={b.key} type="button" onClick={() => setSel(sel === b.key ? null : b.key)} aria-pressed={sel === b.key}
                aria-label={`${weekly ? `Week of ${fmtShort(b.key)}` : fmtDay(b.key)}: ${b.v == null ? "nothing logged" : fmt(b.v)}`}
                style={{ height: "100%", padding: 0, border: 0, background: "none", cursor: "pointer", display: "flex", alignItems: "flex-end", minWidth: 0 }}>
                <span style={{ display: "block", width: "100%", height: b.v ? `${Math.max(4, (b.v / top) * 100)}%` : 3, borderRadius: 3,
                  opacity: sel && sel !== b.key ? 0.35 : 1, outline: sel === b.key ? "2px solid var(--navy)" : "none", outlineOffset: 2,
                  background: b.v == null ? "var(--line-soft)" : b.ok == null ? "var(--kingfisher)" : b.ok ? tone.good : tone.bad }} />
              </button>
            ))}
          </div>
        </div>
      ) : (
        <p className="cap">Nothing logged in this range.</p>
      )}
      <p className="cap">{fmtShort(from)} to {fmtShort(lastDay)}{weekly ? ", one bar per week" : ""}. Dashed line is {lineText}.</p>
      {tab === "sleep" ? (() => {
        // The tapped night (or week), otherwise the average over the range.
        const inRange = stages.filter((x) => x.day >= from && x.day <= lastDay);
        const pool = !sel ? inRange : weekly ? inRange.filter((x) => x.day >= sel && x.day < addDays(sel, 7)) : inRange.filter((x) => x.day === sel);
        const title = !sel ? "Average sleep stages" : weekly ? `Average sleep stages, week of ${fmtShort(sel)}` : `Sleep stages for ${fmtDay(sel)}`;
        return <StageBlock title={title} pool={pool} />;
      })() : null}
    </section>
  );
}

const STAGES = [
  { k: "deep", l: "Deep", c: "var(--navy-fill)" },
  { k: "rem", l: "REM", c: "var(--kingfisher)" },
  { k: "light", l: "Light", c: "var(--lagoon)" },
  { k: "awake", l: "Awake", c: "var(--ember)" },
] as const;
const hm = (h: number) => { const m = Math.round(h * 60); return m >= 60 ? `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m` : `${m}m`; };

/** One stacked bar (deep / REM / light / awake) plus a legend with the time in each, and Garmin's sleep score. */
function StageBlock({ title, pool }: { title: string; pool: SleepStages[] }) {
  if (!pool.length) return (
    <div style={{ display: "grid", gap: 6, borderTop: "1px solid var(--line-soft)", paddingTop: 16 }}>
      <p style={{ fontSize: 18, fontWeight: 800 }}>{title}</p>
      <p style={{ fontSize: 16, color: "var(--muted)" }}>No Garmin stages for this.</p>
    </div>
  );
  const avg = (f: (x: SleepStages) => number) => pool.reduce((t, x) => t + f(x), 0) / pool.length;
  const v = { deep: avg((x) => x.deep), rem: avg((x) => x.rem), light: avg((x) => x.light), awake: avg((x) => x.awake) };
  const total = v.deep + v.rem + v.light + v.awake || 1;
  const scores = pool.map((x) => x.score).filter((x): x is number => x != null);
  const score = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null;
  // One full-width row per stage (colour, name, time) so nothing wraps on a phone; score last, same style.
  const line = (key: string, swatch: string | null, label: string, value: ReactNode) => (
    <div key={key} style={{ display: "flex", alignItems: "center", gap: 12, fontSize: 18, padding: "10px 0", borderTop: "1px solid var(--line-soft)" }}>
      <span aria-hidden style={{ width: 16, height: 16, borderRadius: 4, background: swatch ?? "transparent", flexShrink: 0 }} />
      <span style={{ fontWeight: 600 }}>{label}</span>
      <b style={{ fontWeight: 800, marginLeft: "auto", whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>{value}</b>
    </div>
  );
  return (
    <div style={{ display: "grid", gap: 14, borderTop: "1px solid var(--line-soft)", paddingTop: 16 }}>
      <p style={{ fontSize: 18, fontWeight: 800 }}>{title}</p>
      <div role="img" aria-label={STAGES.map((s) => `${s.l} ${hm(v[s.k])}`).join(", ")}
        style={{ display: "flex", height: 22, borderRadius: 11, overflow: "hidden", gap: 2 }}>
        {STAGES.map((s) => v[s.k] > 0 ? <span key={s.k} style={{ flex: v[s.k] / total, background: s.c }} /> : null)}
      </div>
      <div>
        {STAGES.map((s) => line(s.k, s.c, s.l, hm(v[s.k])))}
        {score != null ? line("score", null, "Sleep score", <span style={{ color: score >= 70 ? "var(--jade)" : "var(--crimson)" }}>{score}</span>) : null}
      </div>
    </div>
  );
}
