import { owedLine, type Owed } from "@/lib/owed";

/** Lifts you skipped earlier and still owe. */
export function OwedCard({ owed, pending, onAdd, onDrop }: { owed: Owed[]; pending: boolean; onAdd: (o: Owed) => void; onDrop: (o: Owed) => void }) {
  return (
    <div className="card cream" style={{ padding: "14px 16px", display: "flex", flexDirection: "column", gap: 10 }}>
      <p className="lab" style={{ color: "var(--navy)" }}>Coach · owed from earlier</p>
      {owed.map((o) => (
        <div key={o.id} style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{ flexGrow: 1, minWidth: 0 }}>
            <p className="ln">{o.name}</p>
            <p className="cap">{owedLine(o)}</p>
            {o.skips30 >= 3 ? <p className="cap" style={{ color: "var(--ember-text)" }}>{o.skips30} skips this month. Is it soreness, or should we swap it?</p> : null}
          </div>
          <button type="button" className="btn2" disabled={pending} onClick={() => onAdd(o)} style={{ flexShrink: 0 }}>Add</button>
          <button type="button" disabled={pending} onClick={() => onDrop(o)} className="pill">Drop</button>
        </div>
      ))}
      <p className="cap" style={{ fontSize: 15 }}>Added for today only. It won&apos;t change this day&apos;s plan.</p>
    </div>
  );
}
