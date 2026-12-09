"use client";

import { useState, useSyncExternalStore, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Sheet } from "@/components/sheet";
import { CoachMark } from "@/components/ui";
import { IconBack, IconCheck } from "@/components/icons";
import { GROUP_LABEL, GROUPS, type Extra, type Group, type GroupStatus, type Nudge } from "@/lib/muscles";
import { w, unit, type Units } from "@/lib/units";
import { addExtra, addToFinisher, saveExtraNote, setFocus, skipLift } from "../../actions";
import { WORKOUT_CAP_MIN, minPerSet } from "@/lib/duration";
import { cols } from "./ab-finisher";

/** How long the workout runs now, and the lifts not started yet (which a new one can swap out). */
export type Budget = { minutes: number; swappable: { id: string; name: string; minutes: number }[] };

export type More = { status: GroupStatus[]; nudge: Nudge | null; extras: Record<Group, Extra[]>; focus: Group | null };

const mmdd = (iso: string) => `${iso.slice(5, 7)}-${iso.slice(8, 10)}-${iso.slice(0, 4)}`;
const lastText = (e: Extra, units: Units) => (e.lastKg ? `${w(e.lastKg, units)} ${unit(units)}` : e.lastDone ? mmdd(e.lastDone) : e.lastDone === null ? "Not yet" : "New");

/** Labelled columns: no "3 × 12 last 8 kg" lines. Reps only when known (ab-finisher moves often have none). */
function Dose({ e, units }: { e: Extra; units: Units }) {
  const cells = [["Sets", String(e.sets)], ...(e.reps ? [["Reps", e.reps]] : []), [e.lastKg ? "Last time" : e.lastDone !== undefined ? "Last done" : "Last time", lastText(e, units)]];
  return (
    <div style={{ display: "grid", gridTemplateColumns: cols(cells.length), gap: 12 }}>
      {cells.map(([l, v]) => (
        <div key={l} style={{ display: "flex", flexDirection: "column", gap: 2 }}>
          <span style={{ fontSize: 15, color: "var(--muted)" }}>{l}</span>
          <span className="disp num" style={{ fontSize: 18, color: "var(--navy)", whiteSpace: "nowrap" }}>{v}</span>
        </div>
      ))}
    </div>
  );
}

const extraMin = (e: Extra) => (e.group === "core" ? 0 : e.sets * minPerSet(e.name));
/** Core moves join the ab finisher; everything else goes in as a lift at the end. */
const addIt = (sessionId: string, e: Extra, afterId: string | null) =>
  e.group === "core" ? addToFinisher(sessionId, e.name, e.sets, e.reps) : addExtra(sessionId, e.name, e.sets, e.reps, afterId);

/** Shown when adding would push the workout past 60 minutes: pick a lift to swap out (it's skipped for today). */
function SwapPicker({ over, options, busy, onSwap, onAddAnyway, onCancel }: {
  over: number; options: Budget["swappable"]; busy: boolean; onSwap: (id: string) => void; onAddAnyway: () => void; onCancel: () => void;
}) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10, borderTop: "1px solid var(--line-soft)", paddingTop: 12 }}>
      <p style={{ margin: 0, fontSize: 16, fontWeight: 600, color: "var(--navy)", lineHeight: 1.4 }}>
        That takes you to about {over} minutes. Swap one out to stay under {WORKOUT_CAP_MIN}:
      </p>
      {options.length ? (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {options.map((o) => (
            <button key={o.id} type="button" className="pill" disabled={busy} onClick={() => onSwap(o.id)} style={{ minHeight: 44 }}>{o.name}</button>
          ))}
        </div>
      ) : <p className="cap">Every lift is already started, so there&apos;s nothing left to swap.</p>}
      <div style={{ display: "flex", gap: 8 }}>
        <button type="button" className="ghost" disabled={busy} onClick={onAddAnyway} style={{ height: 44, flex: 1 }}>Add anyway</button>
        <button type="button" className="ghost" disabled={busy} onClick={onCancel} style={{ height: 44, flex: 1 }}>Cancel</button>
      </div>
    </div>
  );
}

/** The Coach's one suggestion for this workout, when a group has been light (or is the user's focus). */
export function CoachNudge({ sessionId, nudge, afterId, units, budget }: { sessionId: string; nudge: Nudge; afterId: string | null; units: Units; budget: Budget }) {
  const router = useRouter();
  const key = `nudge-off:${sessionId}`;
  // "Not today" is remembered on this phone for this workout.
  const dismissed = useSyncExternalStore(subscribeStorage, () => { try { return localStorage.getItem(key); } catch { return null; } }, () => null);
  const [hidden, setHidden] = useState(false);
  const [picking, setPicking] = useState(false);
  const [pending, start] = useTransition();
  if (hidden || dismissed === nudge.extra.name) return null;
  const over = budget.minutes + extraMin(nudge.extra);
  const add = (swapOut?: string) => start(async () => {
    if (swapOut) await skipLift(swapOut, "time");
    await addIt(sessionId, nudge.extra, afterId);
    router.refresh();
  });
  return (
    <section className="card cream" aria-label="Coach suggestion" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
      <p style={{ margin: 0, display: "flex", alignItems: "center", gap: 8, fontSize: 15, fontWeight: 700, color: "var(--rust)" }}>
        <CoachMark size={26} />Coach · {GROUP_LABEL[nudge.group]}
      </p>
      <p style={{ margin: 0, fontSize: 17, fontWeight: 600, lineHeight: 1.4, color: "var(--navy)" }}>{nudge.text}</p>
      <Dose e={nudge.extra} units={units} />
      <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10 }}>
        <button type="button" className="btn" disabled={pending} style={{ height: 48 }}
          onClick={() => (over > WORKOUT_CAP_MIN ? setPicking(!picking) : add())}>
          {pending ? "Adding…" : over > WORKOUT_CAP_MIN ? "Swap it in" : "Add to workout"}
        </button>
        <button type="button" className="ghost" disabled={pending} style={{ height: 48 }}
          onClick={() => { try { localStorage.setItem(key, nudge.extra.name); } catch {} setHidden(true); }}>
          Not today
        </button>
      </div>
      {picking ? <SwapPicker over={over} options={budget.swappable} busy={pending} onSwap={(id) => add(id)} onAddAnyway={() => add()} onCancel={() => setPicking(false)} /> : null}
    </section>
  );
}

/** "Want more?" button and its sheet: pick a group, tell the Coach (optional), add extras for today only. */
export function WantMore({ sessionId, more, afterId, units, budget }: { sessionId: string; more: More; afterId: string | null; units: Units; budget: Budget }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [group, setGroup] = useState<Group | null>(null);
  const [step, setStep] = useState<"pick" | "list">("pick");
  const [note, setNote] = useState("");
  const [added, setAdded] = useState<string[]>([]);
  const [focus, setFocusOn] = useState<Group | null>(more.focus);
  // Minutes and swappable lifts as they change while the sheet is open (the page refreshes on close).
  const [mins, setMins] = useState(budget.minutes);
  const [gone, setGone] = useState<string[]>([]);
  const [picking, setPicking] = useState<string | null>(null);
  const options = budget.swappable.filter((o) => !gone.includes(o.id));
  const add = (e: Extra, swapOut?: string) => start(async () => {
    const out = swapOut ? options.find((o) => o.id === swapOut) : null;
    if (out) await skipLift(out.id, "time");
    await addIt(sessionId, e, afterId);
    setAdded((a) => (e.group === "core" ? [e.name] : [...a, e.name]));
    setMins((m) => m + extraMin(e) - (out?.minutes ?? 0));
    if (out) setGone((g) => [...g, out.id]);
    setPicking(null);
  });
  const [pending, start] = useTransition();

  const close = () => {
    setOpen(false); setStep("pick"); setGroup(null); setNote("");
    if (added.length) { setAdded([]); router.refresh(); }
  };
  const statusOf = (g: Group) => more.status.find((s) => s.group === g);

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="card flat"
        style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, minHeight: 64, padding: "10px 12px", border: "2px solid var(--kingfisher)", background: "var(--surface)", cursor: "pointer", color: "var(--navy)", fontSize: 16, fontWeight: 700, width: "100%" }}>
        <Spark />Want more?
      </button>

      {open ? (
        <Sheet title={step === "pick" ? "What do you want more of?" : `More ${group ? GROUP_LABEL[group].toLowerCase() : ""}`} onClose={close}>
          {step === "pick" ? (
            <>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10 }}>
                {GROUPS.map((g) => {
                  const st = statusOf(g);
                  const on = group === g;
                  return (
                    <button key={g} type="button" onClick={() => setGroup(g)} aria-pressed={on}
                      style={{ minHeight: 72, borderRadius: 14, border: on ? "2px solid var(--rust)" : "1px solid var(--line)", background: on ? "var(--tint-ember-soft)" : "var(--surface)",
                        display: "flex", flexDirection: "column", alignItems: "flex-start", justifyContent: "center", gap: 2, padding: "8px 14px", color: "var(--navy)", cursor: "pointer", textAlign: "left" }}>
                      <span style={{ fontSize: 17, fontWeight: 700 }}>{GROUP_LABEL[g]}</span>
                      {st ? <span style={{ fontSize: 15, fontWeight: 600, color: st.light ? "var(--ember-text)" : "var(--jade)" }}>{st.light ? "Light lately" : "On track"}</span> : null}
                    </button>
                  );
                })}
              </div>
              <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <span style={{ fontSize: 16, fontWeight: 600, color: "var(--navy)" }}>Tell the Coach <span style={{ fontWeight: 400, color: "var(--muted)" }}>(optional)</span></span>
                <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="e.g. left shoulder feels tight"
                  style={{ height: 52, borderRadius: 12, border: "1px solid var(--line-strong)", background: "var(--surface)", padding: "0 14px", fontSize: 16, color: "var(--navy)" }} />
              </label>
              <button type="button" className="btn" disabled={!group || pending}
                onClick={() => start(async () => {
                  if (note.trim()) await saveExtraNote(sessionId, `${GROUP_LABEL[group!]}: ${note.trim()}`);
                  setStep("list");
                })}>
                Show suggestions
              </button>
            </>
          ) : group ? (
            <>
              <button type="button" className="pill" onClick={() => setStep("pick")} style={{ alignSelf: "flex-start" }}><IconBack size={18} />Back</button>
              <div className="feature" style={{ padding: "14px 16px", gap: 6, borderRadius: 16 }}>
                <p style={{ margin: 0, display: "flex", alignItems: "center", gap: 8, fontSize: 15, fontWeight: 700, color: "var(--ember)" }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/brand/coltasi-bird-dark.svg" alt="" width={26} height={26} />Coach
                </p>
                <p style={{ margin: 0, fontSize: 16, fontWeight: 600, lineHeight: 1.45 }}>{coachLine(group, statusOf(group))}</p>
              </div>
              {more.extras[group].length ? more.extras[group].map((e) => {
                const done = added.includes(e.name);
                return (
                  <div key={e.name} className="card" style={{ padding: "14px 16px", display: "flex", flexDirection: "column", gap: 12 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                      <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 4 }}>
                        <span style={{ fontSize: 17, fontWeight: 700, color: "var(--navy)" }}>{e.name}</span>
                        <span className="tag blue" style={{ alignSelf: "flex-start" }}>{e.target}</span>
                      </div>
                      {done ? (
                        <span className="btn small" style={{ background: "var(--jade)" }}><IconCheck size={16} />Added</span>
                      ) : (
                        <button type="button" className="btn small" disabled={pending}
                          onClick={() => (mins + extraMin(e) > WORKOUT_CAP_MIN ? setPicking(picking === e.name ? null : e.name) : add(e))}>
                          {mins + extraMin(e) > WORKOUT_CAP_MIN ? "Swap in" : "Add"}
                        </button>
                      )}
                    </div>
                    <Dose e={e} units={units} />
                    {picking === e.name ? <SwapPicker over={mins + extraMin(e)} options={options} busy={pending} onSwap={(id) => add(e, id)} onAddAnyway={() => add(e)} onCancel={() => setPicking(null)} /> : null}
                  </div>
                );
              }) : <p className="cap">Everything for this group is already in today&apos;s workout.</p>}
              <p className="cap">{group === "core" ? "Your pick becomes today's ab finisher." : `Added for today only, at the end of your workout. Your workout is about ${mins} minutes.`}</p>
              <div className="card" style={{ padding: "14px 16px", display: "flex", alignItems: "center", gap: 12 }}>
                <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 2 }}>
                  <span style={{ fontSize: 16, fontWeight: 700, color: "var(--navy)" }}>Keep {GROUP_LABEL[group].toLowerCase()} as a focus</span>
                  <span className="cap">For 4 weeks, the Coach suggests a {ONE[group]} move on days that train it</span>
                </div>
                <button type="button" role="switch" aria-checked={focus === group} aria-label={`Keep ${GROUP_LABEL[group].toLowerCase()} as a focus`} disabled={pending}
                  onClick={() => { const next = focus === group ? null : group; setFocusOn(next); start(async () => { await setFocus(next); }); }}
                  style={{ width: 52, height: 32, borderRadius: 16, border: 0, background: focus === group ? "var(--kingfisher)" : "var(--line-strong)", position: "relative", flexShrink: 0, cursor: "pointer" }}>
                  <span style={{ position: "absolute", top: 4, left: focus === group ? 24 : 4, width: 24, height: 24, borderRadius: 12, background: "#fff", transition: "left 150ms" }} />
                </button>
              </div>
              <button type="button" className="btn" style={{ background: "var(--navy-fill)", color: "#fff" }} onClick={close}>Done</button>
            </>
          ) : null}
        </Sheet>
      ) : null}
    </>
  );
}

const ONE: Record<Group, string> = { shoulders: "shoulder", back: "back", chest: "chest", arms: "arm", legs: "leg", core: "core" };

function coachLine(g: Group, st: GroupStatus | undefined): string {
  const n = st ? Math.round(st.perWeek) : null;
  const got = n == null ? "" : `${GROUP_LABEL[g]} got ${n} ${n === 1 ? "set" : "sets"} a week this month. `;
  if (g === "shoulders") return `${got}These hit the parts pressing misses: the sides and backs of your shoulders.`;
  if (g === "back") return `${got}A mix of rows and pulls, so you work your back from more than one angle.`;
  return `${got}Pick one or two. Quality sets beat piling on volume.`;
}

function subscribeStorage(cb: () => void) {
  window.addEventListener("storage", cb);
  return () => window.removeEventListener("storage", cb);
}

function Spark() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--kingfisher)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1" />
    </svg>
  );
}
