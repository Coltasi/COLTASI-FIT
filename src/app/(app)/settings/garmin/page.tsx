import { BackHeader } from "@/components/ui";
import { getContext } from "@/lib/data";
import { GarminConnect, type GarminStatus } from "./garmin-connect";

/** Settings → Garmin: each person links their own Garmin with their own key. Nothing links on its own. */
export default async function GarminPage() {
  const { supabase, user } = await getContext();
  const { data } = await supabase.from("garmin_links").select("key_hint, connected_at, last_sync_at, last_error, last_error_at").eq("user_id", user.id).maybeSingle();
  return (
    <main className="screen" style={{ gap: 20 }}>
      <BackHeader href="/settings" label="Settings" title="Garmin" />
      <GarminConnect status={(data as GarminStatus | null) ?? null} />
    </main>
  );
}
