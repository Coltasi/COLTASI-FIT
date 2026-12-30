"use client";

import { useEffect, useState, type ReactNode } from "react";
import { barTouchStyle, useBarTouch } from "@/components/bar-touch";
import { stepTotalLine } from "@/lib/step-total";
import { addDays, daysBetween, fmtDay, fmtDate } from "@/lib/dates";
import { SLEEP_GOAL_H, STEP_GOAL, kcalOnTarget, proteinHit } from "@/lib/rules";

/** One logged day. `target` is that day's goal. */
export type HabitDay = { day: string; value: number; target?: number | null; protein?: number };
/** Garmin's sleep stages for a night (filed under night_of, like sleep), in hours. */
export type SleepStages = { day: string; deep: number; rem: number; light: number; awake: number; score: number | null };
export type HabitKey = "sleep" | "steps" | "food";

const RANGES = [{ k: "1w", l: "1W", days: 7 }, { k: "1m", l: "1M", days: 31 }, { k: "3m", l: "3M", days: 91 }, { k: "6m", l: "6M", days: 183 }, { k: "ytd", l: "YTD", days: null }, { k: "1y", l: "1Y", days: 365 }] as const;
type RangeKey = (typeof RANGES)[number]["k"];
const TABS: { k: HabitKey; l: string }[] = [{ k: "sleep", l: "Sleep" }, { k: "steps", l: "Steps" }, { k: "food", l: "Food" }];
const STORE_KEY = "coltasi.habits.tab";
const SLEEP_H = SLEEP_GOAL_H, STEPS = STEP_GOAL;
/** Hit / missed colours. Steps use brand blue (10k+) and orange (under); sleep and food stay green / red. */
const toneFor = (k: HabitKey) => (k === "steps" ? { good: "var(--kingfisher)", bad: "var(--ember)", goodText: "var(--kingfisher-text)", badText: "var(--ember-text)" } : { good: "var(--jade)", bad: "var(--crimson)", goodText: "var(--jade)", badText: "var(--crimson)" });

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const n0 = (v: number) => Math.round(v).toLocaleString("en-US");
const h1 = (v: number) => `${Math.round(v * 10) / 10} h`;

/** Whether a day hit its goal: sleep 7 h+, steps 10,000+, food inside that day's calorie range. */
function hit(k: HabitKey, d: { value: number; target?: number | null }): boolean | null {
  if (k === "sleep") return d.value >= SLEEP_H;
  if (k === "steps") return d.value >= STEPS;
  return d.target ? kcalOnTarget(d.value, d.target) : null;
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
  const avg = mean(rows.map((d) => d.value));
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
  const touch = useBarTouch(bars.map((b) => b.key), sel, setSel);
  const line = tab === "sleep" ? SLEEP_H : tab === "steps" ? STEPS : kcalTarget;
  const top = Math.max(line ?? 0, ...rows.map((d) => d.value), tab === "sleep" ? 9 : 0) * 1.08 || 1;

  const ticks = tab === "sleep" ? [5, SLEEP_H, 9].filter((t) => t < top) : line ? [line] : [];
  const tickLabel = (t: number) => (tab === "sleep" ? `${t} h` : tab === "steps" ? `${Math.round(t / 1000)}k` : n0(t));
  // Most recent night logged (sleep is filed under the night it started), shown big above the chart.
  const lastNight = data.sleep.filter((d) => d.day <= lastDay).reduce<HabitDay | null>((a, d) => (!a || d.day > a.day ? d : a), null);
  const tone = toneFor(tab);
  const picked = sel ? bars.find((b) => b.key === sel) ?? null : null;
  const fmt = (v: number) => (tab === "sleep" ? h1(v) : n0(v));
  const avgProtein = tab === "food" ? mean(rows.map((d) => d.protein ?? 0)) : null;
  const goalText = tab === "sleep" ? `nights at ${SLEEP_H} h or more` : tab === "steps" ? "days at 10,000 or more" : "days on calorie target";
  const goalShort = tab === "steps" ? "days at 10k" : tab === "food" ? "days on target" : "nights at 7 h";
  const avgLabel = tab === "sleep" ? "avg per night" : tab === "steps" ? "avg a day" : `avg kcal${kcalTarget ? ` / ${n0(kcalTarget)}` : ""}`;
  const avgGood = avg == null ? null : tab === "food" ? (kcalTarget ? kcalOnTarget(avg, kcalTarget) : null) : hit(tab, { value: avg });
  const lineText = tab === "sleep" ? `${SLEEP_H} hours` : tab === "steps" ? "10,000 steps" : "your calorie target";

  return (
    <section className="card" style={{ padding: "16px 18px", display: "grid", gap: 16 }} aria-label="Sleep, steps and food">
      <p className="sec">{only === "steps" ? "Steps over time" : "Daily habits"}</p>

      {only ? null : <div className="segc" role="tablist" aria-label="Show" style={{ gridTemplateColumns: "repeat(3, minmax(0,1fr))" }}>
        {TABS.map((t) => (
          <button key={t.k} type="button" role="tab" aria-selected={tab === t.k} className={tab === t.k ? "on" : ""} onClick={() => pickTab(t.k)} style={{ height: 48, fontSize: 16 }}>{t.l}</button>
        ))}
      </div>}

      {tab === "sleep" && lastNight ? (
        <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 12, padding: "14px 16px", borderRadius: 14, background: "var(--tint-blue)" }}>
          <span style={{ fontSize: 18, fontWeight: 700, color: "var(--navy)" }}>{lastNight.day === lastDay ? "Last night" : fmtDay(lastNight.day)}</span>
          <b style={{ fontSize: 40, fontWeight: 800, lineHeight: 1, color: hit("sleep", lastNight) ? "var(--good-text)" : "var(--bad-text)", fontVariantNumeric: "tabular-nums" }}>{h1(lastNight.value)}</b>
        </div>
      ) : null}

      <div role="group" aria-label="Time range" style={{ display: "grid", gridTemplateColumns: `repeat(${RANGES.length}, minmax(0,1fr))`, gap: 6 }}>
        {RANGES.map((x) => (
          <button key={x.k} type="button" aria-pressed={range === x.k} onClick={() => setRange(x.k)}
            className="pill" style={{ padding: 0, minWidth: 0, ...(range === x.k ? { background: "var(--rust)", borderColor: "var(--rust)", color: "#fff", fontWeight: 800 } : {}) }}>{x.l}</button>
        ))}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        <div className="stat">
          <b style={{ color: avgGood == null ? undefined : avgGood ? tone.goodText : tone.badText }}>{avg == null ? "–" : fmt(avg)}</b>
          <span>{avgLabel}</span>
        </div>
        {tab === "food" ? (
          <div className="stat">
            <b style={{ color: avgProtein == null || !proteinTarget ? undefined : proteinHit(avgProtein, proteinTarget) ? "var(--good-text)" : "var(--bad-text)" }}>{avgProtein == null ? "–" : `${Math.round(avgProtein)} g`}</b>
            <span>avg protein{proteinTarget ? ` / ${proteinTarget} g` : ""}</span>
          </div>
        ) : tab === "steps" ? (
          <div className="stat">
            <b>{rows.length ? stepTotalLine(rows.reduce((t, d) => t + d.value, 0)) : "–"}</b>
            <span>total steps</span>
          </div>
        ) : (
          <div className="stat">
            <b>{scored.length ? `${hits} of ${scored.length}` : "–"}</b>
            <span>{goalText}</span>
          </div>
        )}
      </div>
      {rows.length ? (
        <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) auto", gap: 8 }}>
        <div style={{ position: "relative", height: tab === "sleep" ? 140 : 96 }} role="group"
          aria-label={`${TABS.find((t) => t.k === tab)!.l} ${weekly ? "per week on average" : "per day"} since ${fmtDate(from)}. Dashed line is ${lineText}. ${tab === "steps" ? "Blue hit it, orange didn't." : "Green hit it, red didn't."}`}>
          {ticks.map((t) => <div key={t} style={{ position: "absolute", left: 0, right: 0, bottom: `${(t / top) * 100}%`, borderTop: t === line ? "1.5px dashed var(--mist)" : "1px solid var(--line-soft)" }} />)}
          <div {...touch.area} style={{ display: "grid", gridTemplateColumns: `repeat(${bars.length}, minmax(0,1fr))`, alignItems: "end", height: "100%", ...barTouchStyle }}>
            {bars.map((b) => (
              <button key={b.key} type="button" onClick={touch.onKey(b.key)} aria-pressed={sel === b.key}
                aria-label={`${weekly ? `Week of ${fmtDate(b.key)}` : fmtDay(b.key)}: ${b.v == null ? "nothing logged" : fmt(b.v)}`}
                style={{ height: "100%", padding: bars.length > 20 ? "0 1.5px" : "0 3px", border: 0, background: "none", cursor: "pointer", display: "flex", alignItems: "flex-end", minWidth: 0 }}>
                <span style={{ display: "block", width: "100%", height: b.v ? `${Math.max(4, (b.v / top) * 100)}%` : 3, borderRadius: 3,
                  opacity: sel && sel !== b.key ? 0.35 : 1, outline: sel === b.key ? "2px solid var(--navy)" : "none", outlineOffset: 2,
                  background: b.v == null ? "var(--line-soft)" : b.ok == null ? "var(--kingfisher)" : b.ok ? tone.good : tone.bad }} />
              </button>
            ))}
          </div>
        </div>
        {/* Scale: the goal line plus, for sleep, 5 h and 9 h, so a bar's height reads as hours without tapping. */}
        <div aria-hidden style={{ position: "relative", height: tab === "sleep" ? 140 : 96, width: tab === "sleep" ? 40 : 52 }}>
          {ticks.map((t) => (
            <span key={t} style={{ position: "absolute", right: 0, bottom: `${(t / top) * 100}%`, transform: "translateY(50%)", fontSize: 15, fontWeight: t === line ? 800 : 600,
              color: t === line ? "var(--navy)" : "var(--muted)", whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>{tickLabel(t)}</span>
          ))}
        </div>
        </div>
      ) : (
        <p className="cap">Nothing logged in this range.</p>
      )}
      {rows.length && (picked || tab !== "sleep") ? (
        <p aria-live="polite" style={{ fontSize: 17, fontWeight: 600, minHeight: 24, margin: 0, color: picked ? "var(--navy)" : "var(--muted)", display: "flex", alignItems: "baseline", flexWrap: "wrap", columnGap: 10 }}>
          {picked
            ? <><span>{weekly ? `Week of ${fmtDate(picked.key)}` : fmtDay(picked.key)}</span><b style={{ fontSize: 30, fontWeight: 800, color: picked.v == null || picked.ok == null ? undefined : picked.ok ? tone.goodText : tone.badText }}>{picked.v == null ? "nothing logged" : `${fmt(picked.v)}${tab === "steps" ? " steps" : tab === "food" ? " kcal" : ""}${weekly && picked.v != null ? " avg" : ""}`}</b></>
            : tab !== "sleep" && scored.length ? `${hits} of ${scored.length} ${goalShort}` : null}
        </p>
      ) : null}
      {tab === "sleep" ? (() => {
        // The tapped night (or week), otherwise the average over the range.
        const inRange = stages.filter((x) => x.day >= from && x.day <= lastDay);
        const pool = !sel ? inRange : weekly ? inRange.filter((x) => x.day >= sel && x.day < addDays(sel, 7)) : inRange.filter((x) => x.day === sel);
        const title = !sel ? "Average sleep stages" : weekly ? `Average sleep stages, week of ${fmtDate(sel)}` : `Sleep stages for ${fmtDay(sel)}`;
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
        {score != null ? line("score", null, "Sleep score", <span style={{ color: score >= 70 ? "var(--good-text)" : "var(--bad-text)" }}>{score}</span>) : null}
      </div>
    </div>
  );
}
