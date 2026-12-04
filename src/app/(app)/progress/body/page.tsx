import Link from "next/link";
import { BackHeader } from "@/components/ui";
import { getContext } from "@/lib/data";
import { addDays, daysBetween, fmtDay, fmtShort, mondayOf } from "@/lib/dates";
import { signed, unit, w } from "@/lib/units";
import { BodyCompChart, type CompPoint, type MetricKey } from "../body-comp-chart";
import { WeighInForm } from "../weigh-in-form";
import type { Num, WeighRow } from "@/lib/rows";
import { onPace, trendRate } from "@/lib/coach";

export default async function BodyPage() {
  const { supabase, today, units, profile } = await getContext();
  const since = addDays(today, -1100);
  const [{ data: wiRows }, { data: scanRows }] = await Promise.all([
    supabase.from("weigh_ins").select("measured_on, weight_kg").gte("measured_on", since).order("measured_on"),
    supabase.from("scans").select("id, scanned_on, weight_kg, body_fat_pct, fat_mass_kg, muscle_mass_kg, water_pct").order("scanned_on", { ascending: false }).limit(40),
  ]);
  const weighIns = ((wiRows ?? []) as WeighRow[]).map((r) => ({ measured_on: r.measured_on, weight_kg: Number(r.weight_kg) }));
  const scans = ((scanRows ?? []) as ({ id: string; scanned_on: string; weight_kg: Num | null; body_fat_pct: number | null; fat_mass_kg: number | null; muscle_mass_kg: number | null; water_pct: number | null })[]).map((r) => ({ ...r, weight_kg: r.weight_kg == null ? null : Number(r.weight_kg) }));

  // Headline weight: latest of weigh-ins and scans.
  const series = [
    ...weighIns.map((p) => ({ d: p.measured_on, kg: p.weight_kg, src: "weigh-in" })),
    ...scans.filter((s) => s.weight_kg != null).map((s) => ({ d: s.scanned_on, kg: s.weight_kg as number, src: "scan" })),
  ].sort((a, b) => (a.d < b.d ? -1 : 1));
  const latest = series.at(-1);

  // Weigh-in days are Mon and Thu (see lib/weigh).
  const monday = mondayOf(today);
  const WEIGH_DAYS = [0, 3];
  const dowToday = daysBetween(monday, today);
  const loggedToday = weighIns.find((p) => p.measured_on === today);
  const nextIdx = WEIGH_DAYS.find((d) => d > dowToday);
  const nextWeigh = nextIdx != null ? addDays(monday, nextIdx) : addDays(monday, 7);
  const due = WEIGH_DAYS.includes(dowToday) && !loggedToday;
  const nextLabelDay = loggedToday || !WEIGH_DAYS.includes(dowToday) ? nextWeigh : today;

  // Body comp series: each scan point as a mass (kg) and as a % of that scan's body weight,
  // whichever the Tanita stored, with the other worked out from the weight.
  const num = (v: unknown) => (v == null || Number.isNaN(Number(v)) ? null : Number(v));
  const asc = [...scans].reverse();
  const scanSet = new Set(scans.map((s) => s.scanned_on as string));
  type Scan = (typeof scans)[number];
  const ofWeight = (s: Scan, kg: number | null, pct: number | null) => ({
    kg: kg ?? (pct != null && s.weight_kg != null ? (pct * s.weight_kg) / 100 : null),
    pct: pct ?? (kg != null && s.weight_kg ? (kg / s.weight_kg) * 100 : null),
  });
  const scanSeries = (pick: (s: Scan) => { kg: number | null; pct: number | null }): CompPoint[] =>
    asc.map((s) => ({ d: s.scanned_on as string, ...pick(s), src: "scan" as const }))
      .filter((p) => p.kg != null || p.pct != null);
  const compSeries: Record<MetricKey, CompPoint[]> = {
    weight: series
      .filter((p) => p.src === "scan" || !scanSet.has(p.d))
      .map((p) => ({ d: p.d, kg: p.kg, pct: null, src: p.src as CompPoint["src"] })),
    muscle: scanSeries((s) => ofWeight(s, num(s.muscle_mass_kg), null)),
    water: scanSeries((s) => ofWeight(s, null, num(s.water_pct))),
    fat: scanSeries((s) => ofWeight(s, num(s.fat_mass_kg), num(s.body_fat_pct))),
  };

  // Hero: where weight is, how far it has come, and the recent rate against the target rate.
  const firstPt = series[0];
  const rate = trendRate(series.map((p) => ({ measured_on: p.d, weight_kg: p.kg })), today);
  const target = profile.target_rate_kg_week == null ? null : Number(profile.target_rate_kg_week);
  const phase = profile.phase ? profile.phase[0].toUpperCase() + profile.phase.slice(1) : null;
  const conv = (kg: number) => (units === "imperial" ? kg * 2.20462 : kg);
  const total = latest && firstPt && latest.d !== firstPt.d ? conv(latest.kg) - conv(firstPt.kg) : null;
  // Binary progress colour: green when moving the right way at (or above) roughly target pace, red otherwise.
  const goingRight = (v: number | null) => (v == null || target == null || target === 0 ? null : Math.sign(v) === Math.sign(target));
  const paced = onPace(rate, target);
  const GOOD = "#4fc59f", BAD = "#f08a7a";
  const totalGood = goingRight(total);

  // Trend line: the last 8 weeks of weights (one per day, weigh-in wins over a scan), against the target pace from the first point.
  const byDay = new Map<string, number>();
  for (const p of series) if (p.d >= addDays(today, -56) && (!byDay.has(p.d) || p.src === "weigh-in")) byDay.set(p.d, p.kg);
  const trend = [...byDay].sort(([a], [b]) => (a < b ? -1 : 1)).map(([d, kg]) => ({ d, kg }));
  const fmtRate = (v: number) => `${Math.abs(Math.round(conv(v) * 10) / 10)} ${unit(units)} a week`;
  const paceLine = rate == null
    ? "A few more weigh-ins and your weekly rate shows here."
    : `${rate === 0 ? "Holding steady" : `${rate < 0 ? "Losing" : "Gaining"} ${fmtRate(rate)}`}.${target != null && target !== 0 ? ` Target is ${Math.abs(Math.round(conv(target) * 10) / 10)}.` : ""}`;

  return (
    <main className="screen" style={{ gap: 22 }}>
      <BackHeader href="/progress" label="Progress" eyebrow={phase ? `Phase: ${phase}` : undefined} title="Body" />
      <Link prefetch={false} href="/progress/scan" className="btn" style={{ height: 56, borderRadius: 16, fontSize: 17 }}>Add Tanita scan</Link>

      {latest ? (
        <section className="feature" aria-label="Weight">
          <p className="eyebrow">Current weight</p>
          <p className="feature-title" style={{ fontSize: 40 }}>{w(latest.kg, units)} {unit(units)}</p>
          {total != null ? <p style={{ fontSize: 17 }}><b style={{ color: totalGood == null ? undefined : totalGood ? GOOD : BAD }}>{signed(total)} {unit(units)}</b> since {fmtDay(firstPt.d)}</p> : null}
          {trend.length >= 2 ? <TrendLine pts={trend} target={target} /> : null}
          {trend.length >= 2 ? (
            <div style={{ display: "flex", gap: 16, fontSize: 15, color: "var(--on-navy-muted)" }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><span style={{ width: 16, height: 3, borderRadius: 2, background: GOOD }} />You</span>
              {target ? <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><span style={{ width: 16, borderTop: "2px dashed var(--on-navy-muted)" }} />Target pace</span> : null}
            </div>
          ) : null}
          <p style={{ display: "flex", alignItems: "flex-start", gap: 8, fontSize: 17, lineHeight: 1.4 }}>
            {paced != null ? (
              <span aria-hidden="true" style={{ width: 22, height: 22, marginTop: 1, borderRadius: "50%", background: paced ? GOOD : BAD, color: "var(--navy)", display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">{paced ? <path d="m5 12 5 5 9-10" /> : <path d="M12 7v6M12 17h.01" />}</svg>
              </span>
            ) : null}
            <span>{paceLine}</span>
          </p>
        </section>
      ) : (
        <section className="card" style={{ padding: 18 }}>
          <p className="ln">No weight logged yet</p>
          <p className="cap" style={{ marginTop: 4 }}>Log a weigh-in below. Your trend appears after a couple of weeks of Monday and Thursday weigh-ins.</p>
        </section>
      )}
      <WeighInForm
        units={units}
        today={today}
        placeholder={latest ? w(latest.kg, units) : units === "imperial" ? "lb" : "kg"}
        due={due}
        label={due ? "Due today" : `Next: ${fmtDay(nextLabelDay)}`}
      />

      {series.length > 1 ? <BodyCompChart series={compSeries} units={units} /> : null}

      <details className="card clip scans" style={{ marginTop: 4 }}>
        <summary style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "16px 18px", cursor: "pointer", listStyle: "none" }}>
          <span><span className="sec" style={{ display: "block" }}>Tanita scan history</span><span className="cap">{scans.length} scans · bioimpedance estimates</span></span>
          <svg className="chev" aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--ember-text)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0, transition: "transform .15s" }}><path d="m6 9 6 6 6-6" /></svg>
        </summary>
        {scans.length ? (
          <div style={{ padding: "0 18px 8px" }}>
            <div style={{ display: "grid", gridTemplateColumns: "1.3fr 1fr 1fr 1fr", gap: 8, padding: "8px 0", borderBottom: "1px solid var(--line-soft)", fontSize: 15, fontWeight: 600, color: "var(--muted)" }}>
              <span>Date</span><span style={{ textAlign: "right" }}>Body fat</span><span style={{ textAlign: "right" }}>Muscle</span><span style={{ textAlign: "right" }}>Weight</span>
            </div>
            {scans.map((s) => (
              <div key={s.id} style={{ display: "grid", gridTemplateColumns: "1.3fr 1fr 1fr 1fr", gap: 8, padding: "12px 0", borderBottom: "1px solid var(--line-soft)", fontSize: 15, color: "var(--navy)" }}>
                <span style={{ fontWeight: 600 }}>{fmtShort(s.scanned_on)}</span>
                <span className="num" style={{ textAlign: "right" }}>{s.body_fat_pct != null ? `${s.body_fat_pct}%` : "–"}</span>
                <span className="num" style={{ textAlign: "right" }}>{s.muscle_mass_kg != null ? w(s.muscle_mass_kg, units) : "–"}</span>
                <span className="num" style={{ textAlign: "right" }}>{s.weight_kg != null ? w(s.weight_kg, units) : "–"}</span>
              </div>
            ))}
            <p className="cap" style={{ padding: "8px 0 4px" }}>Muscle and weight in {unit(units)}</p>
          </div>
        ) : <p className="cap" style={{ padding: "0 18px 12px", fontSize: 15 }}>No scans yet.</p>}
      </details>
    </main>
  );
}

/** Your weight over the last 8 weeks (solid) against the target pace from where the window starts (dashed). */
function TrendLine({ pts, target }: { pts: { d: string; kg: number }[]; target: number | null }) {
  const W = 320, H = 110, pad = 8;
  const t0 = new Date(pts[0].d + "T12:00:00Z").getTime();
  const days = (d: string) => (new Date(d + "T12:00:00Z").getTime() - t0) / 864e5;
  const span = Math.max(1, days(pts.at(-1)!.d));
  const targetEnd = target ? pts[0].kg + (target * span) / 7 : null;
  const all = [...pts.map((p) => p.kg), ...(targetEnd != null ? [targetEnd] : [])];
  const lo = Math.min(...all) - 0.3, hi = Math.max(...all) + 0.3;
  const x = (d: number) => pad + (d / span) * (W - pad * 2);
  const y = (kg: number) => pad + ((hi - kg) / (hi - lo)) * (H - pad * 2);
  const line = pts.map((p) => `${x(days(p.d)).toFixed(1)},${y(p.kg).toFixed(1)}`).join(" ");
  const last = pts.at(-1)!;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Weight over the last 8 weeks against your target pace" style={{ display: "block", marginTop: 6 }}>
      {targetEnd != null ? <line x1={x(0)} y1={y(pts[0].kg)} x2={x(span)} y2={y(targetEnd)} stroke="#c3cfe0" strokeWidth={1.5} strokeDasharray="5 5" /> : null}
      <polyline points={line} fill="none" stroke="#4fc59f" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={x(days(last.d))} cy={y(last.kg)} r={5} fill="#4fc59f" />
    </svg>
  );
}
