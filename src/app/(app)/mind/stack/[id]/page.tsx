import { notFound } from "next/navigation";
import { BackHeader } from "@/components/ui";
import { getContext } from "@/lib/data";
import { addDays, fmtShort } from "@/lib/dates";
import { doseText, type StackItem } from "@/lib/mind";
import { stopItem } from "../../actions";
import { ItemForm } from "./item-form";

export default async function StackItemPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (id === "new") {
    return (
      <main className="screen no-tabs">
        <BackHeader href="/mind/stack" label="My stack" eyebrow="My stack" title="Add to stack" />
        <ItemForm item={null} />
      </main>
    );
  }
  const { supabase } = await getContext();
  const [{ data }, { data: doses }] = await Promise.all([
    supabase.from("stack_items").select("id, name, kind, dose, unit, timing, started_on, stopped_on").eq("id", id).maybeSingle(),
    supabase.from("stack_doses").select("dose, unit, from_date").eq("item_id", id).order("from_date", { ascending: false }),
  ]);
  if (!data) notFound();
  const item = data as StackItem;
  const hist = (doses ?? []) as { dose: number | null; unit: string | null; from_date: string }[];

  return (
    <main className="screen no-tabs">
      <BackHeader href="/mind/stack" label="My stack" eyebrow="My stack" title={`Edit ${item.name}`} />
      <ItemForm item={item} />

      {hist.length ? (
        <section className="card" style={{ padding: 16, display: "grid", gap: 4 }}>
          <p className="sec" style={{ marginBottom: 4 }}>Dose history</p>
          {hist.map((h, i) => (
            <div key={h.from_date} style={{ padding: "8px 0" }}>
              <p style={{ fontSize: 17, fontWeight: 700 }}>{doseText(h) || "No dose set"}</p>
              <p className="cap">{fmtShort(h.from_date)} → {i === 0 ? (item.stopped_on ? fmtShort(item.stopped_on) : "now") : fmtShort(addDays(hist[i - 1].from_date, -1))}</p>
            </div>
          ))}
        </section>
      ) : null}

      <form action={stopItem}>
        <input type="hidden" name="id" value={item.id} />
        <button className="ghost" type="submit" style={{ color: "var(--crimson)" }}>Stop taking {item.name}</button>
      </form>
    </main>
  );
}
