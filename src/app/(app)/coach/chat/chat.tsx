"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { IconSend } from "@/components/icons";
import { CoachMark } from "@/components/ui";
import { removeNote, sendMessage, type ChatMessage } from "../actions";

const STARTERS = ["What can I do better?", "How was my week?", "Is my diet ok?"];

const bubble = (me: boolean): CSSProperties => ({
  alignSelf: me ? "flex-end" : "flex-start", maxWidth: "86%", padding: "12px 14px", fontSize: 16, lineHeight: 1.45, whiteSpace: "pre-line", overflowWrap: "anywhere",
  borderRadius: me ? "18px 18px 4px 18px" : "18px 18px 18px 4px",
  background: me ? "var(--navy-fill)" : "var(--surface)", color: me ? "#fff" : "var(--navy)", border: me ? 0 : "1px solid var(--line)",
});

export function Chat({ initial }: { initial: ChatMessage[] }) {
  const router = useRouter();
  const [messages, setMessages] = useState(initial);
  const [text, setText] = useState("");
  const [sending, setSending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);

  // Open on, and follow, the newest message.
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [messages, sending, error]);

  async function send(value: string) {
    const body = value.trim();
    if (!body || sending) return;
    setSending(body); setText(""); setError(null);
    const out = await sendMessage(body).catch(() => ({ error: "No connection. Try again when you're online." }));
    setSending(null);
    if ("error" in out) { setError(out.error); setText(body); return; }
    setMessages((m) => [...m, ...out.messages]);
  }
  async function forget(id: string) {
    if (await removeNote(id).catch(() => false)) setMessages((m) => m.map((x) => (x.id === id ? { ...x, note: null } : x)));
    else setError("Couldn't remove that. Try again.");
  }

  return (
    <main style={{ maxWidth: 480, margin: "0 auto", minHeight: "100dvh", display: "flex", flexDirection: "column" }}>
      <header style={{ position: "sticky", top: 0, zIndex: 2, display: "flex", alignItems: "center", gap: 10, padding: "14px 20px", background: "var(--bg)", borderBottom: "1px solid var(--line)" }}>
        <CoachMark size={28} />
        <h1 className="disp" style={{ flex: 1, fontSize: 24, fontWeight: 800, color: "var(--navy)" }}>Coach</h1>
        <button type="button" className="btn2" onClick={() => (window.history.length > 1 ? router.back() : router.push("/"))}>Close</button>
      </header>

      <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 12, padding: "16px 20px" }} aria-live="polite">
        {!messages.length && !sending ? <p style={bubble(false)}>Tell me what&apos;s been going on, or ask me anything about your training, food or sleep.</p> : null}
        {messages.map((m) => (
          <div key={m.id} style={{ display: "contents" }}>
            <p style={bubble(m.role === "me")}>{m.body}</p>
            {m.note ? (
              <div style={{ alignSelf: "flex-end", maxWidth: "100%", display: "flex", alignItems: "center", gap: 8 }}>
                <span style={{ padding: "8px 12px", borderRadius: 10, background: "var(--pill-good-bg)", color: "var(--pill-good-fg)", fontSize: 15, fontWeight: 600 }}>Saved: {m.note}</span>
                <button type="button" className="pill" onClick={() => forget(m.id)}>Remove</button>
              </div>
            ) : null}
          </div>
        ))}
        {sending ? <><p style={bubble(true)}>{sending}</p><p style={bubble(false)}>Thinking it through…</p></> : null}
        {error ? <p role="alert" style={{ fontSize: 15, fontWeight: 600, color: "var(--crimson)" }}>{error}</p> : null}
        <div ref={end} style={{ scrollMarginBottom: 160 }} />
      </div>

      <div style={{ position: "sticky", bottom: 0, background: "var(--bg)", borderTop: "1px solid var(--line)", padding: "10px 20px calc(14px + env(safe-area-inset-bottom))", display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ display: "flex", gap: 8, overflowX: "auto" }}>
          {STARTERS.map((s) => <button key={s} type="button" className="pill" disabled={!!sending} onClick={() => send(s)} style={{ minHeight: 44 }}>{s}</button>)}
        </div>
        <form style={{ display: "flex", gap: 8 }} onSubmit={(e) => { e.preventDefault(); void send(text); }}>
          <input className="fld" value={text} onChange={(e) => setText(e.target.value)} placeholder="Tell Coach anything" aria-label="Message Coach" maxLength={1000} autoComplete="off" style={{ flex: 1, minWidth: 0 }} />
          <button type="submit" aria-label="Send" disabled={!!sending}
            style={{ width: 50, height: 50, borderRadius: 14, border: 0, background: "var(--rust)", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", flexShrink: 0 }}>
            <IconSend />
          </button>
        </form>
      </div>
    </main>
  );
}
