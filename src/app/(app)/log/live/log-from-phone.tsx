"use client";

import { useEffect, useState, type ReactNode } from "react";
import { IconBack, IconMoon, IconScale, IconShoe, IconSun } from "@/components/icons";
import { StackBadge } from "@/components/stack-badge";
import { addDays, fmtDay, fmtDate } from "@/lib/dates";
import { TIMING_LABEL, doseText, needsSupport, type StackItem } from "@/lib/mind";
import { isWeighDay } from "@/lib/weigh";
import { w } from "@/lib/units";
import { phoneToday, refreshMe, useMeKit } from "@/lib/offline/me";
import type { MeKit } from "@/lib/offline/me-state";
import { MorningCheck } from "../../checkin/morning-check";
import { EveningCheck } from "../../checkin/evening-check";
import { stepStreak } from "@/lib/check-call";
import { CheckInForm } from "../../mind/checkin/checkin-form";
import { EveningSummary } from "../../mind/evening-card";
import { type TickItem } from "../../mind/stack-ticks";
import { StackSection } from "../../mind/stack-section";
import { SupportCard } from "../../mind/support-card";
import { ItemForm } from "../../mind/stack/[id]/item-form";
import { StopButton } from "../../mind/stack/stop-button";
import { SleepForm } from "../../sleep/sleep-form";
import { StepsScreen } from "../../steps/steps-screen";
import { WeighInForm } from "../../progress/weigh-in-form";

const VIEWS = ["home", "morning", "evening", "mind", "checkin", "stack", "item", "sleep", "steps", "weigh"] as const;
type View = { v: (typeof VIEWS)[number]; id?: string; support?: boolean; saved?: string };

const ticks = (k: MeKit, day: string): TickItem[] => {
  const done = new Set(k.ticks.filter((t) => t.day === day).map((t) => t.item_id));
  return k.items.filter((i) => !i.stopped_on).sort((a, b) => a.kind.localeCompare(b.kind)).map((i) => ({
    id: i.id, name: i.name, kind: i.kind, done: done.has(i.id), timing: i.timing,
    sub: [doseText(i), i.timing ? TIMING_LABEL[i.timing]?.toLowerCase() : null].filter(Boolean).join(" · "),
  }));
};

export function LogFromPhone() {
  const kit = useMeKit();
  const [today, setToday] = useState<string | null>(null);
  const [view, setView] = useState<View>({ v: "home" });

  // Read the address and the phone's date after mounting (the saved page may be days old).
  useEffect(() => {
    const t = setTimeout(() => {
      const q = new URLSearchParams(window.location.search);
      const v = VIEWS.find((x) => x === q.get("view")) ?? "home";
      setView({ v, id: q.get("id") ?? undefined, support: q.get("support") === "1" });
      setToday(phoneToday());
      void refreshMe();
    }, 0);
    return () => clearTimeout(t);
  }, []);

  // The Evening button on the Log sheet points at the evening card.
  const ready = !!kit && !!today;
  useEffect(() => {
    if (ready && window.location.hash === "#evening") document.getElementById("evening")?.scrollIntoView();
  }, [ready]);

  if (kit === undefined || !today) return <main className="screen"><p style={{ fontSize: 17 }}>Opening…</p></main>;
  if (!kit) {
    return (
      <main className="screen">
        <h1 className="sec">Log</h1>
        <p style={{ fontSize: 17, lineHeight: 1.5 }}>This phone has no saved copy yet. Open the app once with signal and logging will work offline after that.</p>
        {/* eslint-disable-next-line @next/next/no-location-assign-relative-destination -- a full load on purpose */}
        <button type="button" className="btn" style={{ height: 52 }} onClick={() => window.location.assign("/")}>Try again</button>
      </main>
    );
  }

  const go = (next: View) => {
    setView(next);
    window.history.replaceState(null, "", `/log/live?view=${next.v}${next.id ? `&id=${next.id}` : ""}`);
    window.scrollTo(0, 0);
  };
  const night = addDays(today, -1);
  const todays = kit.checkins.find((c) => c.day === today) ?? null;
  const lastNight = kit.sleep.find((s) => s.night_of === night) ?? null;
  const header = (title: string, back: View, label: string, eyebrow?: string) => (
    <div style={{ display: "grid", gap: 10, justifyItems: "start" }}>
      <button type="button" className="pill" onClick={() => go(back)}><IconBack size={18} />{label}</button>
      <div>
        {eyebrow ? <p className="lab">{eyebrow}</p> : null}
        <h1 className="sec">{title}</h1>
      </div>
    </div>
  );
  const home: View = { v: "home" };
  const mind: View = { v: "mind" };
  const stack: View = { v: "stack" };
  const checked = (support: boolean) => go({ v: "mind", support, saved: "Checked in. Saved." });

  if (view.v === "morning") {
    return <MorningCheck key={today} tabs today={today} nights={kit.sleep.filter((s) => s.night_of < today)} checks={kit.checkins} stack={ticks(kit, today)} onClose={() => go(home)} />;
  }
  if (view.v === "evening") {
    // The phone has steps and answers, but not workouts, food or habits: those wait for signal.
    const walked = new Map(kit.steps.map((s) => [s.day, s.steps]));
    return (
      <EveningCheck key={today} tabs trainedKnown={false} streak={stepStreak(walked, today)} proteinHit={false} habits={[]} onClose={() => go(home)}
        days={Array.from({ length: 7 }, (_, i) => addDays(today, i - 6)).map((d) => ({ day: d, steps: walked.get(d) ?? null, trained: null, row: kit.evenings.find((e) => e.day === d) ?? null }))} />
    );
  }
  if (view.v === "checkin") {
    return <main className="screen">{header("Check-in", mind, "Mind", fmtDay(today))}<CheckInForm key={today} day={today} initial={todays} onDone={checked} dock="dock" /></main>;
  }
  if (view.v === "mind") {
    const items = ticks(kit, today);
    const evenings = kit.evenings.filter((e) => e.day > addDays(today, -7) && e.day <= today);
    return (
      <main className="screen">
        {header("Mind", home, "Back", fmtDay(today))}
        {view.support || needsSupport(todays) ? <SupportCard /> : null}
        <section className="feature" aria-label="Today's check-in">
          <p className="eyebrow">Today&apos;s check-in</p>
          <p className="feature-title">{view.saved ?? (todays ? "You've checked in today" : "How are you doing today?")}</p>
          <button type="button" className={todays ? "btn2" : "btn"} style={{ width: "100%", height: 52 }} onClick={() => go({ v: "checkin" })}>{todays ? "Edit today's check-in" : "Start check-in"}</button>
        </section>
        <EveningSummary day={today} rows={evenings} habits={[]}
          action={(label, done) => <button type="button" className={done ? "ghost" : "btn"} onClick={() => go({ v: "evening" })}>{label}</button>} />
        <StackSection day={today} items={kit.items} ticks={kit.ticks}
          edit={<button type="button" className="pill" onClick={() => go(stack)}>{items.length ? "Edit" : "Add"}</button>} />
      </main>
    );
  }
  if (view.v === "stack") {
    const row = (i: StackItem) => (
      <div key={i.id} className="row" style={{ padding: "14px 16px", opacity: i.stopped_on ? 0.6 : 1 }}>
        <StackBadge name={i.name} kind={i.kind} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <p style={{ fontSize: 17, fontWeight: 700 }}>{i.name}</p>
          <p className="cap">{[doseText(i), i.timing ? TIMING_LABEL[i.timing]?.toLowerCase() : null, i.stopped_on ? `stopped ${fmtDate(i.stopped_on)}` : `since ${fmtDate(i.started_on)}`].filter(Boolean).join(" · ")}</p>
        </div>
        {i.stopped_on
          ? <StopButton itemId={i.id} restart className="pill" onDone={() => {}}>Restart</StopButton>
          : <button type="button" className="pill" onClick={() => go({ v: "item", id: i.id })}>Edit</button>}
      </div>
    );
    const list = (title: string, rows: StackItem[]) => (
      <>
        <h2 className="sec">{title}</h2>
        {rows.length ? <div className="card clip">{rows.map(row)}</div> : <p className="cap">None added.</p>}
      </>
    );
    const active = kit.items.filter((i) => !i.stopped_on);
    const stopped = kit.items.filter((i) => i.stopped_on);
    return (
      <main className="screen">
        {header("My stack", mind, "Mind")}
        {list("Medication", active.filter((i) => i.kind === "medication"))}
        {list("Supplements", active.filter((i) => i.kind === "supplement"))}
        <button type="button" className="btn" style={{ height: 52 }} onClick={() => go({ v: "item", id: "new" })}>+ Add medication or supplement</button>
        {stopped.length ? list("Stopped", stopped) : null}
      </main>
    );
  }
  if (view.v === "item") {
    const item = kit.items.find((i) => i.id === view.id) ?? null;
    return (
      <main className="screen">
        {header(item ? item.name : "Add to stack", stack, "My stack")}
        <ItemForm key={item?.id ?? "new"} item={item} onDone={() => go(stack)} />
        {item && !item.stopped_on ? <StopButton itemId={item.id} className="ghost" style={{ color: "var(--bad-text)" }} onDone={() => go(stack)}>Stop taking {item.name}</StopButton> : null}
      </main>
    );
  }
  if (view.v === "sleep") {
    return (
      <main className="screen">
        {header("Log sleep", home, "Back", `Last night · ${fmtDay(night)}`)}
        <SleepForm key={night} night={night} initial={lastNight ? { hours: lastNight.hours, wake_feeling: lastNight.wake_feeling, flags: lastNight.flags, note: lastNight.note ?? "" } : null} onDone={() => go(home)} />
      </main>
    );
  }
  if (view.v === "steps") {
    return <main className="screen" style={{ gap: 20 }}>{header("Steps", home, "Back")}<StepsScreen key={today} data={kit.steps} today={today} initialDay={today} /></main>;
  }
  if (view.v === "weigh") {
    const latest = [...kit.weighIns].sort((a, b) => a.day.localeCompare(b.day)).at(-1);
    const due = isWeighDay(today) && !kit.weighIns.some((x) => x.day === today) && !kit.scanDays.includes(today);
    return (
      <main className="screen">
        {header("Weigh-in", home, "Back")}
        <WeighInForm units={kit.units} placeholder={latest ? w(latest.kg, kit.units) : kit.units === "imperial" ? "lb" : "kg"} due={due} label={due ? "Due today" : "Today"} />
        {latest ? <p className="cap">Last: {w(latest.kg, kit.units)} on {fmtDate(latest.day)}.</p> : null}
      </main>
    );
  }

  const tile = (v: View["v"], title: string, icon: ReactNode, due: boolean) => (
    <button type="button" className={`logbtn${due ? " due" : ""}`} style={{ cursor: "pointer", font: "inherit" }} onClick={() => go({ v })}>{icon}{title}</button>
  );
  return (
    <main className="screen">
      <h1 className="sec">Log</h1>
      <div className="logrow">
        {tile("morning", "Morning", <IconSun size={20} />, !todays)}
        {tile("evening", "Evening", <IconMoon size={20} />, false)}
        {tile("mind", "Mind", <IconMoon size={20} />, false)}
        {tile("sleep", "Sleep", <IconMoon size={20} />, false)}
        {tile("weigh", "Weigh-in", <IconScale size={20} />, isWeighDay(today) && !kit.weighIns.some((x) => x.day === today))}
        {tile("steps", "Steps", <IconShoe size={20} />, false)}
      </div>
    </main>
  );
}
