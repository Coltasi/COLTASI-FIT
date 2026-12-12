import { createClient } from "@/lib/supabase/server";
import type { ChatMessage } from "../actions";
import { Chat } from "./chat";

export default async function ChatPage() {
  const supabase = await createClient();
  const { data } = await supabase.from("coach_messages").select("id, role, body, note").order("created_at", { ascending: false }).limit(60);
  return <Chat initial={((data ?? []) as ChatMessage[]).reverse()} />;
}
