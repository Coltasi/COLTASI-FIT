"use client";

import { useActionState, useState } from "react";
import { TIMINGS, type StackItem } from "@/lib/mind";
import { saveItem } from "../../actions";
import { StackBadge, stackLook } from "@/components/stack-badge";

export function ItemForm({ item }: { item: StackItem | null }) {
  const [state, action, pending] = useActionState(saveItem, { error: null as string | null });
  const [kind, setKind] = useState<"medication" | "supplement">(item?.kind ?? "supplement");
  const [timing, setTiming] = useState<string>(item?.timing ?? "");
  const [name, setName] = useState(item?.name ?? "");
  return (
    <form action={action} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {item ? <input type="hidden" name="id" value={item.id} /> : null}
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="timing" value={timing} />

      <div className="segc" role="radiogroup" aria-label="Type">
        {(["medication", "supplement"] as const).map((k) => (
          <button key={k} type="button" role="radio" aria-checked={kind === k} className={kind === k ? "on" : ""} onClick={() => setKind(k)} style={{ height: 44, fontSize: 16 }}>
            {k === "medication" ? "Medication" : "Supplement"}
          </button>
        ))}
      </div>

      <div className="card" style={{ padding: "12px 16px", display: "flex", alignItems: "center", gap: 14 }}>
        <StackBadge name={name} kind={kind} size={52} />
        <div style={{ minWidth: 0 }}>
          <p style={{ fontSize: 17, fontWeight: 700 }}>{name.trim() || (kind === "medication" ? "New medication" : "New supplement")}</p>
          <p className="cap">Icon: {stackLook(name, kind).label}. Picked from the name.</p>
        </div>
      </div>

      <label><span className="flab">Name</span>
        <input className="fld" name="name" value={name} onChange={(e) => setName(e.target.value)} placeholder={kind === "medication" ? "Bupropion" : "Creatine"} maxLength={60} required />
      </label>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
        <label><span className="flab">Dose</span>
          <input className="fld" name="dose" inputMode="decimal" defaultValue={item?.dose == null ? "" : String(Number(item.dose))} placeholder={kind === "medication" ? "300" : "5"} />
        </label>
        <label><span className="flab">Unit</span>
          <input className="fld" name="unit" defaultValue={item?.unit ?? ""} placeholder={kind === "medication" ? "mg XL" : "g"} maxLength={20} />
        </label>
      </div>

      <div>
        <span className="flab">When</span>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {TIMINGS.map((t) => (
            <button key={t.v} type="button" aria-pressed={timing === t.v} className={`chip${timing === t.v ? " on" : ""}`} onClick={() => setTiming(timing === t.v ? "" : t.v)}>{t.l}</button>
          ))}
        </div>
      </div>

      {item ? <p className="cap">Changing the dose keeps the old one in the dose history, so the Coach can see before and after.</p> : null}
      {state.error ? <p className="err">{state.error}</p> : null}
      <button className="btn" type="submit" disabled={pending}>{pending ? "Saving…" : item ? "Save" : "Add to my stack"}</button>
    </form>
  );
}
