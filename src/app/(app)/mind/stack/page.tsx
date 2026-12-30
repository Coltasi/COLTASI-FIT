import Link from "next/link";
import { BackHeader } from "@/components/ui";
import { getContext } from "@/lib/data";
import { fmtDate } from "@/lib/dates";
import { TIMING_LABEL, doseText, type StackItem } from "@/lib/mind";
import { StopButton } from "./stop-button";
import { StackBadge } from "@/components/stack-badge";

function Row({ i }: { i: StackItem }) {
  const bits = [doseText(i), i.timing ? TIMING_LABEL[i.timing]?.toLowerCase() : null, i.stopped_on ? `stopped ${fmtDate(i.stopped_on)}` : `since ${fmtDate(i.started_on)}`].filter(Boolean);
  return (
    <div className="row" style={{ padding: "14px 16px", opacity: i.stopped_on ? 0.6 : 1 }}>
      <StackBadge name={i.name} kind={i.kind} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <p style={{ fontSize: 17, fontWeight: 700 }}>{i.name}</p>
        <p className="cap">{bits.join(" · ")}</p>
      </div>
      {i.stopped_on ? (
        <StopButton itemId={i.id} restart className="pill">Restart</StopButton>
      ) : (
        <Link prefetch={false} href={`/mind/stack/${i.id}`} className="pill">Edit</Link>
      )}
    </div>
  );
}

export default async function StackPage({ searchParams }: { searchParams: Promise<{ from?: string }> }) {
  const settings = (await searchParams).from === "settings";
  const { supabase } = await getContext();
  const { data } = await supabase.from("stack_items").select("id, name, kind, dose, unit, timing, started_on, stopped_on").order("created_at");
  const items = (data ?? []) as StackItem[];
  const active = items.filter((i) => !i.stopped_on);
  const meds = active.filter((i) => i.kind === "medication");
  const supps = active.filter((i) => i.kind === "supplement");
  const stopped = items.filter((i) => i.stopped_on);

  return (
    <main className="screen no-tabs">
      <BackHeader href={settings ? "/settings" : "/mind"} label={settings ? "Settings" : "Mind"} title="Supplements and meds" />
      <p className="cap" style={{ fontSize: 16 }}>Medication names and doses stay in the app. They never go in the weekly email.</p>

      <h2 className="sec">Medication</h2>
      {meds.length ? <div className="card clip">{meds.map((i) => <Row key={i.id} i={i} />)}</div> : <p className="cap">None added.</p>}

      <h2 className="sec">Supplements</h2>
      {supps.length ? <div className="card clip">{supps.map((i) => <Row key={i.id} i={i} />)}</div> : <p className="cap">None added.</p>}

      <Link prefetch={false} href="/mind/stack/new" className="btn">+ Add medication or supplement</Link>

      {stopped.length ? (
        <>
          <h2 className="sec">Stopped</h2>
          <div className="card clip">{stopped.map((i) => <Row key={i.id} i={i} />)}</div>
        </>
      ) : null}
    </main>
  );
}
