import { BackHeader } from "@/components/ui";
import { getContext } from "@/lib/data";
import { fmtDay } from "@/lib/dates";
import { SCALES, isGood, toFive, tone, type CheckInRow } from "@/lib/mind";

export default async function MindHistoryPage() {
  const { supabase } = await getContext();
  const { data } = await supabase.from("mind_checkins")
    .select("day, mood, energy, anxiety, depression, appetite, sex_drive, breathwork, journaling, side_effects, notes")
    .order("day", { ascending: false }).limit(120);
  const rows = (data ?? []) as CheckInRow[];
  return (
    <main className="screen no-tabs">
      <BackHeader href="/mind" label="Mind" eyebrow="Mind" title="History" />
      {rows.length ? rows.map((c) => (
        <section key={c.day} className="card" style={{ padding: 16, display: "grid", gap: 10 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
            <p style={{ fontSize: 17, fontWeight: 800 }}>{fmtDay(c.day)}</p>
            {isGood("mood", c.mood) && isGood("depression", c.depression)
              ? <span className="tag jade">Good day</span>
              : <span className="tag crimson">Rough day</span>}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0,1fr))", gap: 8 }}>
            {SCALES.filter((s) => c[s.k] != null).map((s) => {
              const v = c[s.k] as number, t = tone(s.k, v);
              return (
                <div key={s.k} style={{ background: t.bg, borderRadius: 12, padding: "8px 10px", minWidth: 0 }}>
                  <p className="disp" style={{ fontSize: 24, color: t.fg }}>{toFive(v)}</p>
                  <p style={{ fontSize: 15, fontWeight: 600, color: t.fg }}>{s.k === "depression" ? "Low mood" : s.l}</p>
                </div>
              );
            })}
          </div>
          {c.side_effects.length ? <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>{c.side_effects.map((s) => <span key={s} className="tag neutral">{s}</span>)}</div> : null}
          {c.notes ? <p style={{ fontSize: 16, lineHeight: 1.45 }}>{c.notes}</p> : null}
        </section>
      )) : <p className="cap">No check-ins yet.</p>}
    </main>
  );
}
