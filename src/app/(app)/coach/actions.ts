"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { chatCoach, writeCoachRead } from "@/lib/coach";
import { currentUser } from "@/lib/supabase/user";

export type ChatMessage = { id: string; role: "me" | "coach"; body: string; note: string | null };

async function signedIn() {
  const supabase = await createClient();
  const user = await currentUser(supabase);
  if (!user) redirect("/login");
  return supabase;
}

/** Sends one message. Nothing is stored unless the Coach answers, so a failed send can simply be retried. */
export async function sendMessage(text: string): Promise<{ messages: ChatMessage[] } | { error: string }> {
  const supabase = await signedIn();
  const body = text.trim().slice(0, 1000);
  if (!body) return { messages: [] };
  const { data: recent } = await supabase.from("coach_messages").select("role, body").order("created_at", { ascending: false }).limit(12);
  const out = await chatCoach(supabase, body, ((recent ?? []) as { role: "me" | "coach"; body: string }[]).reverse());
  if (!out) return { error: "Coach couldn't answer just now. Try again in a minute." };
  const now = Date.now();
  const { data, error } = await supabase.from("coach_messages").insert([
    { role: "me", body, note: out.note, created_at: new Date(now).toISOString() },
    { role: "coach", body: out.reply, note: null, created_at: new Date(now + 1).toISOString() },
  ]).select("id, role, body, note, created_at").order("created_at");
  if (error) return { error: "That didn't save. Try again." };
  return { messages: data as ChatMessage[] };
}

/** Forgets a saved note; the message itself stays in the thread. */
export async function removeNote(id: string): Promise<boolean> {
  const supabase = await signedIn();
  const { error } = await supabase.from("coach_messages").update({ note: null }).eq("id", id);
  return !error;
}

/** Rewrites the latest read from today's data (same kind and source), e.g. after logging sleep. */
export async function refreshRead() {
  const supabase = await createClient();
  const user = await currentUser(supabase);
  if (!user) redirect("/login");
  const { data } = await supabase.from("coach_reads").select("id, kind, source_id").order("created_at", { ascending: false }).limit(1);
  const last = data?.[0];
  await writeCoachRead(supabase, { kind: (last?.kind as "session" | "weigh_in" | "scan") ?? "weigh_in", sourceId: last?.source_id ?? undefined });
  // Replace, don't pile up: the refreshed read takes the old one's place.
  if (last) await supabase.from("coach_reads").delete().eq("id", last.id);
  revalidatePath("/", "layout");
}
