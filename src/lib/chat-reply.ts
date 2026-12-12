/** The chat model answers with JSON {reply, note}. Anything else is treated as a plain reply with nothing saved. */
export function parseReply(text: string): { reply: string; note: string | null } {
  const clean = (s: string) => s.replace(/\s*—\s*/g, ", ").trim();
  const m = text.match(/\{[\s\S]*\}/);
  if (m) {
    try {
      const j = JSON.parse(m[0]) as { reply?: unknown; note?: unknown };
      if (typeof j.reply === "string" && j.reply.trim()) {
        const note = typeof j.note === "string" ? clean(j.note).slice(0, 160) : "";
        return { reply: clean(j.reply).slice(0, 2000), note: note && note.toLowerCase() !== "null" ? note : null };
      }
    } catch {}
  }
  return { reply: clean(text).slice(0, 2000), note: null };
}
