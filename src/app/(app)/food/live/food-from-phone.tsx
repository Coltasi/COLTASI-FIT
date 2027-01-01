"use client";

import { useEffect, useState } from "react";
import { IconBack, IconChevron, IconGlass, IconPlus } from "@/components/icons";
import { addDays, fmtDay, todayIn } from "@/lib/dates";
import { macroLine, portionText, scale } from "@/lib/portion";
import { refreshFood, useFoodKit } from "@/lib/offline/food";
import { useSync } from "@/lib/offline/use-sync";
import { listPhotos, removePhoto, type HeldPhoto } from "@/lib/offline/food-photos";
import { enqueue, uuid } from "@/lib/offline/outbox";
import { numbersProblem } from "@/lib/food-shared";
import { CaloriesCard } from "../calories-card";
import { HeldPhotos } from "../held-photos";
import { HeldMeals } from "../held-meals";
import { EstimateTag } from "../estimate-tag";
import { EditFoods } from "../edit-foods";
import { AddFood } from "../add/add-food";
import { DrinkForm } from "../add/drink/drink-form";
import { Portion, draftAmount, draftLabel, type Draft } from "../add/portion";

type View = { v: "day" } | { v: "add" } | { v: "drink" } | { v: "edit"; id: string } | { v: "type"; photo: HeldPhoto };

export function FoodFromPhone() {
  const kit = useFoodKit();
  const { items, online } = useSync();
  const [today, setToday] = useState<string | null>(null);
  const [day, setDay] = useState<string | null>(null);
  const [view, setView] = useState<View>({ v: "day" });

  // Read the address and the phone's date after mounting (the saved page may be days old).
  useEffect(() => {
    const t = setTimeout(() => {
      const now = todayIn(Intl.DateTimeFormat().resolvedOptions().timeZone);
      const q = new URLSearchParams(window.location.search);
      const d = q.get("day");
      setToday(now);
      setDay(d && /^\d{4}-\d{2}-\d{2}$/.test(d) && d <= now ? d : now);
      const v = q.get("view");
      if (v === "add" || v === "drink") setView({ v });
      if (v === "type") void listPhotos().then((all) => {
        const photo = all.find((p) => p.id === q.get("photo"));
        if (photo) setView({ v: "type", photo });
      });
      void refreshFood();
    }, 0);
    return () => clearTimeout(t);
  }, []);

  if (kit === undefined || !today || !day) return <main className="screen"><p style={{ fontSize: 17 }}>Opening…</p></main>;
  if (!kit) {
    return (
      <main className="screen">
        <h1 className="sec">Food</h1>
        <p style={{ fontSize: 17, lineHeight: 1.5 }}>This phone has no saved copy of your food yet. Open the Food tab once with signal and it will work offline after that.</p>
        {/* eslint-disable-next-line @next/next/no-location-assign-relative-destination -- a full load on purpose */}
        <button type="button" className="btn" style={{ height: 52 }} onClick={() => window.location.assign("/food")}>Try again</button>
      </main>
    );
  }

  const min = kit.from < addDays(today, -13) ? addDays(today, -13) : kit.from;
  const queued = new Set(items.flatMap((q) => q.op.a === "food" ? [q.op.entry.id] : q.op.a === "foodDrink" ? [q.op.id] : q.op.a === "foodEdit" ? q.op.edits.map((e) => e.id) : []));
  const rows = kit.entries.filter((e) => e.day === day).sort((a, b) => a.at.localeCompare(b.at));
  const sum = (f: (r: (typeof rows)[number]) => number) => rows.reduce((t, r) => t + f(r), 0);
  const title = day === today ? "Today" : fmtDay(day);
  const home = () => { setView({ v: "day" }); window.scrollTo(0, 0); };
  const header = (label: string) => (
    <div style={{ display: "grid", gap: 10, justifyItems: "start" }}>
      <button type="button" className="pill" onClick={home}><IconBack size={18} />Food</button>
      <h1 className="sec">{label} · {title}</h1>
    </div>
  );

  if (view.v === "add") {
    return (
      <main className="screen">
        {header("Add food")}
        <AddFood day={day} back="/food" saved={kit.saved} onDone={home} />
        <button type="button" className="btn2" style={{ height: 52 }} onClick={() => setView({ v: "drink" })}><IconGlass size={20} />Add a drink</button>
      </main>
    );
  }
  if (view.v === "drink") return <main className="screen">{header("Add a drink")}<DrinkForm day={day} done="/food" onDone={home} /></main>;
  if (view.v === "edit") {
    const items = rows.filter((r) => r.id === view.id).map((r) => {
      const s = kit.saved.find((x) => x.id === r.savedId);
      return { ...r, saved_foods: s ? { kcal: s.label.kcal, protein_g: s.label.protein_g, carbs_g: s.label.carbs_g, fat_g: s.label.fat_g, fiber_g: s.label.fiber_g ?? null, base_g: s.label.baseG } : null };
    });
    return <main className="screen">{header("Edit")}<EditFoods key={view.id} items={items} day={day} today={today} min={min} exitHref="/food" onExit={home} /></main>;
  }
  if (view.v === "type") return <main className="screen">{header("Type it in")}<TypePhoto photo={view.photo} onDone={home} /></main>;

  return (
    <main className="screen" style={{ gap: 20 }}>
      <h1 className="sec">Food</h1>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <button type="button" className="btn2" aria-label="Previous day" disabled={day <= min} onClick={() => setDay(addDays(day, -1))} style={{ width: 48, height: 48, padding: 0, fontSize: 22 }}>‹</button>
        <p className="fld" style={{ flex: 1, minWidth: 0, height: 48, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 700 }}>{title}</p>
        <button type="button" className="btn2" aria-label="Next day" disabled={day >= today} onClick={() => setDay(addDays(day, 1))} style={{ width: 48, height: 48, padding: 0, fontSize: 22 }}>›</button>
      </div>

      <button type="button" className="btn" style={{ height: 60, borderRadius: 16, fontSize: 18 }} onClick={() => setView({ v: "add" })}><IconPlus size={22} />Add food</button>

      <HeldPhotos day={day} onType={(photo) => setView({ v: "type", photo })} />
      <HeldMeals day={day} />

      <CaloriesCard kcal={sum((r) => r.kcal)} protein={sum((r) => r.protein_g)} carbs={sum((r) => r.carbs_g ?? 0)} fat={sum((r) => r.fat_g ?? 0)} fiber={sum((r) => r.fiber_g ?? 0)} noFiber={rows.filter((r) => r.fiber_g == null && r.kcal > 0).length} targets={kit.targets} />

      <section className="card" aria-label="Food log" style={{ padding: "16px 20px" }}>
        <h2 className="sec">Food log</h2>
        {rows.length ? (
          <div className="list">
            {rows.map((r) => (
              <button key={r.id} type="button" className="li" aria-label={`Edit ${r.name}`} onClick={() => setView({ v: "edit", id: r.id })}
                style={{ width: "100%", background: "none", border: 0, textAlign: "left", font: "inherit", color: "inherit", cursor: "pointer", gap: 10 }}>
                <span style={{ flexGrow: 1, minWidth: 0 }}>
                  <span className="t" style={{ display: "block", fontSize: 17, lineHeight: 1.3 }}>{r.name}</span>
                  {r.source === "out" ? <EstimateTag place={r.place} /> : null}
                  <span className="s" style={{ display: "block" }}>{r.portion ? `${r.portion} · ` : ""}{macroLine(r)}</span>
                  {queued.has(r.id) ? <Waiting /> : null}
                </span>
                <span className="v">{Math.round(r.kcal).toLocaleString("en-US")} kcal</span>
                <IconChevron size={18} />
              </button>
            ))}
          </div>
        ) : <p style={{ fontSize: 17, color: "var(--muted)", paddingTop: 10 }}>Nothing logged {day === today ? "yet today" : "this day"}.</p>}
      </section>

      {online ?
      <button type="button" className="btn2" style={{ height: 52 }} onClick={() => window.location.assign(day === today ? "/food" : `/food?day=${day}`)}>Open the full Food screen</button> : null}
    </main>
  );
}

/** The blue cloud used on queued sets, with words: this entry is only on the phone so far. */
function Waiting() {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 6, color: "var(--kingfisher-text)", fontSize: 15, fontWeight: 700, marginTop: 2 }}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M7 18a4.6 4.4 0 0 1 0-8.8A5 4.5 0 0 1 17.8 10h.7a3.8 4 0 0 1 0 8H7z" /></svg>
      Waiting to sync
    </span>
  );
}

/** A held photo you'd rather fill in yourself: same form as Add food, with the grams already in. */
function TypePhoto({ photo, onDone }: { photo: HeldPhoto; onDone: () => void }) {
  const [draft, setDraft] = useState<Draft>({ name: photo.name, kcal: "", protein: "", carbs: "", fat: "", fiber: "", per: "100g", packG: "", amount: String(photo.grams), source: "manual" });
  const [saveIt, setSaveIt] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function submit() {
    const label = draftLabel(draft), amount = draftAmount(draft);
    if (!draft.name.trim()) { setErr("Give it a name."); return; }
    if (!label || !amount) { setErr("Enter the calories and the grams."); return; }
    const m = scale(label, amount);
    const bad = numbersProblem(m) ?? numbersProblem(label, "The label");
    if (bad) { setErr(bad); return; }
    setBusy(true);
    try {
      await enqueue({
        a: "food", savedId: null, amount, save: saveIt ? { id: uuid(), label, amount } : null,
        entry: { id: photo.id, day: photo.day, name: draft.name.trim().slice(0, 80), ...m, portion: portionText(label, amount), source: "manual", at: photo.at },
      });
      await removePhoto(photo.id);
      onDone();
    } catch { setBusy(false); setErr("Couldn't save on this phone."); }
  }

  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={photo.photo} alt="Your food" style={{ width: "100%", maxHeight: 260, objectFit: "contain", borderRadius: 12 }} />
      {err ? <p className="err">{err}</p> : null}
      <Portion draft={draft} onChange={setDraft} saveIt={saveIt} onSaveIt={setSaveIt} busy={busy} onSubmit={submit} />
    </>
  );
}
