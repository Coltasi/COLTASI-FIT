import Link from "next/link";
import { BackHeader } from "@/components/ui";
import { getContext } from "@/lib/data";
import { addDays, daysBetween, fmtDay, fmtDate, mondayOf } from "@/lib/dates";
import { unit, w } from "@/lib/units";
import { BodyCompChart, type CompPoint, type MetricKey } from "../body-comp-chart";
import { WeighInForm } from "../weigh-in-form";
import type { Num, WeighRow } from "@/lib/rows";
import { onPace, trendRate } from "@/lib/trend";
import { getOnTrack } from "@/lib/on-track-data";

export default async function BodyPage() {
  const { supabase, today, units, profile } = await getContext();
  const since = addDays(today, -1100);
  const [{ data: wiRows }, { data: scanRows }, track] = await Promise.all([
    supabase.from("weigh_ins").select("measured_on, weight_kg").gte("measured_on", since).order("measured_on"),
    supabase.from("scans").select("id, scanned_on, weight_kg, body_fat_pct, fat_mass_kg, muscle_mass_kg, water_pct").order("scanned_on", { ascending: false }).limit(40),
    getOnTrack(supabase, today, profile),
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
  const rate = trendRate(series.map((p) => ({ measured_on: p.d, weight_kg: p.kg })), today);
  const target = profile.target_rate_kg_week == null ? null : Number(profile.target_rate_kg_week);
  const phase = profile.phase ? profile.phase[0].toUpperCase() + profile.phase.slice(1) : null;
  const conv = (kg: number) => (units === "imperial" ? kg * 2.20462 : kg);
  // Fat is the goal, so the dot follows the same verdict as Progress; weight pace only decides without one.
  const paced = track?.verdict.good ?? onPace(rate, target);
  const goalKg = track?.goalKg ?? (profile.goal_weight_kg == null ? null : Number(profile.goal_weight_kg));
  const toGo = latest && goalKg != null ? latest.kg - goalKg : null;
  // A date only when the trend really is heading there, and not years away.
  const weeksLeft = toGo != null && rate != null && Math.abs(toGo) >= 0.3 && Math.abs(rate) >= 0.05 && toGo > 0 === rate < 0 ? Math.abs(toGo / rate) : null;
  const goalLine = weeksLeft != null && weeksLeft <= 104 ? ` At this pace you reach ${w(goalKg!, units)} ${unit(units)} around ${fmtDate(addDays(today, Math.round(weeksLeft * 7)))}.` : "";

  const fmtRate = (v: number) => `${Math.abs(Math.round(conv(v) * 10) / 10)} ${unit(units)} a week`;
  const paceLine = rate == null
    ? "A few more weigh-ins and your weekly rate shows here."
    : `${rate === 0 ? "Holding steady" : `${rate < 0 ? "Losing" : "Gaining"} ${fmtRate(rate)}`}.${target != null && target !== 0 ? ` Target is ${Math.abs(Math.round(conv(target) * 10) / 10)}.` : ""}`;

  return (
    <main className="screen" style={{ gap: 22 }}>
      <BackHeader href="/progress" label="Progress" eyebrow={phase ? `Phase: ${phase}` : undefined} title="Body" />
      {series.length ? (
        <BodyCompChart series={compSeries} units={units}
          weightNote={rate == null ? null : { text: paceLine + goalLine, good: paced }} />
      ) : (
        <section className="card" style={{ padding: 18 }}>
          <p className="ln">No weight logged yet</p>
          <p className="cap" style={{ marginTop: 4 }}>Log a weigh-in below. Your trend appears after a couple of weeks of Monday and Thursday weigh-ins.</p>
        </section>
      )}

      <WeighInForm
        units={units}
        placeholder={latest ? w(latest.kg, units) : units === "imperial" ? "lb" : "kg"}
        due={due}
        label={due ? "Due today" : `Next: ${fmtDay(nextLabelDay)}`}
      />
      <Link prefetch={false} href="/progress/scan" className="btn" style={{ height: 56, borderRadius: 16, fontSize: 17 }}>Add Tanita scan</Link>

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
                <span style={{ fontWeight: 600 }}>{fmtDate(s.scanned_on)}</span>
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
