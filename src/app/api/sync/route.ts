import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { currentUser } from "@/lib/supabase/user";
import { getTz } from "@/lib/tz";
import { BadOp, runOp } from "@/lib/train-ops";
import { runFoodOp } from "@/lib/food-ops";
import { runMeOp } from "@/lib/me-ops";
import { isFoodOp, isMeOp, type QueuedOp } from "@/lib/offline/types";

const MAX_BATCH = 40;
const isUuid = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

/**
 * The phone's offline outbox sends its saved changes here, oldest first. Each is applied once
 * (its id is recorded in sync_ops), in order, stopping at the first one that fails so nothing
 * lands out of order. The answer says which went through; the phone deletes only those.
 */
export async function POST(req: Request) {
  const supabase = await createClient();
  const user = await currentUser(supabase);
  if (!user) return NextResponse.json({ error: "signed out" }, { status: 401 });
  const body = await req.json().catch(() => null);
  const ops = (Array.isArray(body?.ops) ? body.ops : []).slice(0, MAX_BATCH) as QueuedOp[];
  const tz = await getTz();
  const ctx = { supabase, userId: user.id, tz };

  const results: { opId: string; ok?: true; rejected?: string }[] = [];
  let error: string | null = null;
  for (const q of ops) {
    if (!isUuid(q?.opId) || !q.op || typeof q.op.a !== "string") { results.push({ opId: String(q?.opId ?? ""), rejected: "malformed" }); continue; }
    const { data: seen } = await supabase.from("sync_ops").select("id").eq("id", q.opId).maybeSingle();
    if (seen) { results.push({ opId: q.opId, ok: true }); continue; }
    try {
      if (isFoodOp(q.op)) await runFoodOp(ctx, q.op);
      else if (isMeOp(q.op)) await runMeOp(ctx, q.op);
      else await runOp(ctx, q.op);
    } catch (e) {
      if (e instanceof BadOp) {
        console.error("Offline change rejected", q.op.a, e.message);
        await supabase.from("sync_ops").insert({ id: q.opId, action: `rejected:${q.op.a}` });
        results.push({ opId: q.opId, rejected: e.message });
        continue;
      }
      error = e instanceof Error ? e.message : "Couldn't save that change.";
      console.error("Offline change failed", q.op.a, error);
      break;
    }
    const { error: logErr } = await supabase.from("sync_ops").insert({ id: q.opId, action: q.op.a });
    // Already recorded (a retry raced this one): still done.
    if (logErr && logErr.code !== "23505") console.error("sync_ops insert failed", logErr.message);
    results.push({ opId: q.opId, ok: true });
  }
  if (results.some((r) => r.ok)) revalidatePath("/", "layout");
  return NextResponse.json({ results, error }, { status: 200, headers: { "cache-control": "no-store" } });
}
