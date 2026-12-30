"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { fmtDate } from "@/lib/dates";

export type GarminStatus = { key_hint: string | null; connected_at: string; last_sync_at: string | null; last_error: string | null; last_error_at: string | null };

const when = (iso: string) => {
  const d = new Date(iso);
  const time = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  const day = d.toLocaleDateString("en-CA");
  return day === new Date().toLocaleDateString("en-CA") ? `today at ${time}` : `${fmtDate(day)} at ${time}`;
};

/** Connect with a pasted key, sync now, or disconnect. Talks to the garmin-sync function as the signed-in user. */
export function GarminConnect({ status }: { status: GarminStatus | null }) {
  const router = useRouter();
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState<null | "connect" | "sync" | "disconnect">(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function call(action: "connect" | "sync" | "disconnect", body: Record<string, unknown> = {}) {
    setBusy(action); setMsg(null);
    try {
      const { data, error } = await createClient().functions.invoke("garmin-sync", { body: { action, ...body } });
      // A 4xx comes back as `error`; its body still carries our message.
      let res = data as { ok?: boolean; days?: number; error?: string } | null;
      if (error) {
        const ctx = (error as { context?: Response }).context;
        res = ctx ? await ctx.json().catch(() => null) : null;
        if (!res?.error) return setMsg({ ok: false, text: "Couldn't reach the server. Try again." });
      }
      if (res?.error) return setMsg({ ok: false, text: res.error });
      if (action === "connect") { setKey(""); setMsg({ ok: true, text: `Connected. Pulled ${res?.days ?? 0} days of steps, sleep and calories.` }); }
      if (action === "sync") setMsg({ ok: true, text: `Synced ${res?.days ?? 0} days.` });
      if (action === "disconnect") setMsg({ ok: true, text: "Disconnected. What's already in the app stays." });
      router.refresh();
    } finally { setBusy(null); }
  }

  const note = msg ? <p style={{ fontSize: 16, fontWeight: 600, color: msg.ok ? "var(--good-text)" : "var(--bad-text)" }} role="status">{msg.text}</p> : null;

  if (status) {
    return (
      <>
        <section className="card" style={{ padding: 18, display: "grid", gap: 12 }}>
          <p style={{ fontSize: 20, fontWeight: 800, color: "var(--navy)" }}>Connected</p>
          <p style={{ fontSize: 16 }}>Steps, sleep hours and calories burned come in every hour. Your daily burn on Food updates from your Garmin average.</p>
          <p style={{ fontSize: 16, color: "var(--muted)" }}>
            {status.last_sync_at ? `Last synced ${when(status.last_sync_at)}` : "Not synced yet"}
            {status.key_hint ? ` · key ending ${status.key_hint}` : ""}
          </p>
          {status.last_error && (!status.last_sync_at || (status.last_error_at ?? "") > status.last_sync_at) ? (
            <p style={{ fontSize: 16, fontWeight: 600, color: "var(--bad-text)" }}>Last sync failed: {status.last_error} If your key expired, make a new one and paste it below.</p>
          ) : null}
          {note}
          <button type="button" className="btn" disabled={!!busy} onClick={() => call("sync")}>{busy === "sync" ? "Syncing…" : "Sync now"}</button>
        </section>

        <KeyForm label="Replace key" hint="Garmin keys expire. When Garmin emails you, make a new key and paste it here." keyVal={key} setKey={setKey} busy={busy} onSubmit={() => call("connect", { key })} />

        <button type="button" className="btn2" style={{ color: "var(--bad-text)" }} disabled={!!busy} onClick={() => call("disconnect")}>{busy === "disconnect" ? "Disconnecting…" : "Disconnect Garmin"}</button>
      </>
    );
  }

  return (
    <>
      <section className="card" style={{ padding: 18, display: "grid", gap: 12 }}>
        <p style={{ fontSize: 20, fontWeight: 800, color: "var(--navy)" }}>Pull in your Garmin data</p>
        <p style={{ fontSize: 16 }}>Optional. Link your own Garmin and your steps, sleep hours and calories burned fill in on their own, every hour.</p>
        <ol style={{ fontSize: 16, lineHeight: 1.5, paddingLeft: 22, display: "grid", gap: 6 }}>
          <li>On a computer, sign in at connect.garmin.com</li>
          <li>Settings, then Personal API Key (near the bottom)</li>
          <li>Create Key, accept, and pick 1 year</li>
          <li>Copy the key straight away (Garmin shows it once) and paste it below</li>
        </ol>
        <a href="https://connect.garmin.com/app/settings/personalApiToken" target="_blank" rel="noreferrer" className="btn2">Open Garmin key page</a>
      </section>
      <KeyForm label="Your Garmin key" hint="Your key is stored privately and only used to read your own data." keyVal={key} setKey={setKey} busy={busy} onSubmit={() => call("connect", { key })} />
      {note}
    </>
  );
}

function KeyForm({ label, hint, keyVal, setKey, busy, onSubmit }: { label: string; hint: string; keyVal: string; setKey: (v: string) => void; busy: string | null; onSubmit: () => void }) {
  return (
    <form className="card" style={{ padding: 18, display: "grid", gap: 10 }} onSubmit={(e) => { e.preventDefault(); if (keyVal.trim()) onSubmit(); }}>
      <label htmlFor="garmin-key" style={{ fontSize: 16, fontWeight: 700 }}>{label}</label>
      <input id="garmin-key" className="fld" type="password" autoComplete="off" spellCheck={false} value={keyVal} onChange={(e) => setKey(e.target.value)} placeholder="Paste key" />
      <p style={{ fontSize: 15, color: "var(--muted)" }}>{hint}</p>
      <button type="submit" className="btn" disabled={!!busy || !keyVal.trim()}>{busy === "connect" ? "Connecting… (pulls 90 days)" : "Connect"}</button>
    </form>
  );
}
