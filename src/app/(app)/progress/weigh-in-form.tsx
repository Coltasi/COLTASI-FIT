"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { enqueue, flushMe } from "@/lib/offline/outbox";
import { phoneToday } from "@/lib/offline/me";
import { toKg, unit, type Units } from "@/lib/units";

export function WeighInForm({ units, placeholder, due, label }: {
  units: Units; placeholder: string; due: boolean; label: string;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [state, setState] = useState<{ error: string | null; ok?: "synced" | "phone" }>({ error: null });
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    // An empty input logs the placeholder, which is the last weight.
    const raw = Number((String(new FormData(form).get("weight") ?? "").trim() || placeholder).replace(",", "."));
    const kg = raw ? toKg(raw, units) : 0;
    if (!kg || kg < 20 || kg > 400) { setState({ error: "Enter your weight." }); return; }
    setPending(true);
    try {
      await enqueue({ a: "weigh", day: phoneToday(), kg });
      form.reset();
      const sent = await flushMe();
      setState({ error: null, ok: sent ? "synced" : "phone" });
      if (sent) router.refresh();
    } catch {
      setState({ error: "This phone couldn't store that. Try again." });
    }
    setPending(false);
  };

  return (
    <form id="weigh-in" onSubmit={submit} className="card" style={{ padding: "16px 18px", scrollMarginTop: 16, border: due ? "2px solid var(--rust)" : undefined }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12 }}>
        <p className="sec" style={{ whiteSpace: "nowrap", color: due ? "var(--ember-text)" : undefined }}>Weigh-in</p>
        <p className="cap" style={{ textAlign: "right" }}>{label}</p>
      </div>
      <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
        <label style={{ flexGrow: 1, position: "relative", display: "block" }}>
          <span className="sr-only">Weight in {unit(units)}</span>
          <input name="weight" inputMode="decimal" placeholder={placeholder} className="fld num"
            style={{ background: "var(--field)", fontSize: 20, paddingRight: 44 }} />
          <span className="cap" style={{ position: "absolute", right: 14, top: 15, fontWeight: 600 }}>{unit(units)}</span>
        </label>
        <button type="submit" className="btn small" style={{ height: 48 }} disabled={pending}>{pending ? "…" : "Log"}</button>
      </div>
      {state.error ? <p className="err" style={{ marginTop: 8 }}>{state.error}</p> : null}
      {state.ok ? <p className="cap" style={{ marginTop: 8, color: "var(--good-text)", fontWeight: 600 }}>{state.ok === "phone" ? "Logged on your phone. It syncs when you're back online." : "Logged."}</p> : null}
    </form>
  );
}
