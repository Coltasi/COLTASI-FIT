/** The weekly email as HTML. Plain tables and bars, no outside images except the logo, so no health numbers leave for a chart site. */
import { fmtDate } from "./shared/dates.ts";
import { changeLine } from "./shared/score.ts";
import type { Week } from "./week.ts";

const APP = "https://www.coltasi.com";
/** The app's own colours (src/app/globals.css). */
const C = { navy: "#17315a", navy2: "#3a568a", onNavy: "#c3cfe0", bg: "#f6f3ec", muted: "#5d656c", line: "#d6d8d0", track: "#e7dfcf", blue: "#2387a6", ember: "#d0612f", rust: "#b44824", good: "#1f6b57", bad: "#9b3030", mint: "#6fe0ae", peach: "#f4b08a" };
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
const r1 = (n: number) => Math.round(n * 10) / 10;
const wordColor = (ok: boolean | null) => (ok == null ? C.muted : ok ? C.good : C.bad);

const section = (title: string, body: string) =>
  `<tr><td style="padding:28px 24px 0;"><h2 style="margin:0 0 6px;font-size:20px;line-height:1.3;font-weight:800;color:${C.navy};">${esc(title)}</h2>${body}</td></tr>`;
const table = (inner: string) => `<table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;">${inner}</table>`;
const heads = (cols: string[]) => `<tr>${cols.map((c, i) => `<th scope="col" align="${i ? "right" : "left"}" style="padding:4px 0 4px ${i ? 8 : 0}px;font-size:15px;font-weight:600;color:${C.muted};">${c}</th>`).join("")}</tr>`;
const cells = (cols: { t: string; c?: string; b?: boolean }[], first = false) =>
  `<tr>${cols.map((x, i) => `<${i ? "td" : 'th scope="row"'} align="${i ? "right" : "left"}" style="padding:11px 0 11px ${i ? 8 : 0}px;font-size:16px;line-height:1.35;font-weight:${x.b || !i ? 700 : 400};color:${x.c ?? C.navy};${first ? "" : `border-top:1px solid ${C.line};`}">${esc(x.t)}</${i ? "td" : "th"}>`).join("")}</tr>`;

const moved = (title: string, list: Week["ups"]) =>
  list.length ? section(title, table(heads(["Lift", "Before", "Now"]) + list.map((m, i) => cells([{ t: m.name }, { t: m.from }, { t: m.to, b: true }], !i)).join(""))) : "";

function nightBars(w: Week) {
  return table(w.nights.map((n) => {
    const pct = n.hours == null ? 0 : Math.max(4, Math.min(100, Math.round((n.hours / 10) * 100)));
    const bar = n.hours == null ? "&nbsp;" : `<div style="width:${pct}%;height:14px;border-radius:7px;background:${n.ok ? C.blue : C.ember};font-size:1px;line-height:14px;">&nbsp;</div>`;
    return `<tr><th scope="row" align="left" width="52" style="padding:5px 0;font-size:16px;font-weight:600;color:${C.navy};">${n.day}</th><td style="padding:5px 0;"><div style="background:${C.track};border-radius:7px;height:14px;">${bar}</div></td><td align="right" width="118" style="padding:5px 0;font-size:16px;color:${n.ok === false ? C.bad : C.navy};white-space:nowrap;">${n.hours == null ? "Not logged" : `${n.hours} h${n.ok ? "" : ", short"}`}</td></tr>`;
  }).join(""));
}

export function renderEmail(w: Week, test: boolean) {
  const t = w.track, v = t?.verdict;
  const range = `${fmtDate(w.from)} to ${fmtDate(w.to)}`;
  const big = v?.title ?? w.todo[0].title;
  const status = v ? (v.good == null ? "too early to say" : v.good ? "you're on track" : "not on track yet") : "here's how it went";
  const small = (s: string) => `<p style="margin:0;font-size:15px;line-height:1.45;font-weight:600;color:${C.onNavy};">${s}</p>`;

  const hero = `<tr><td style="background:${C.navy};padding:24px;">
${small("Am I on track?")}
<p style="margin:2px 0 4px;font-size:36px;line-height:1.15;font-weight:800;color:${v?.good ? C.mint : v?.good === false ? C.peach : "#ffffff"};">${esc(big)}</p>
${v ? `<p style="margin:0;font-size:18px;line-height:1.45;font-weight:700;color:#ffffff;">${esc(v.line)}</p>` : ""}
${t ? `<p style="margin:10px 0 0;font-size:18px;line-height:1.45;color:#ffffff;"><strong style="font-size:24px;">${r1(t.now.fatPct)}%</strong> body fat now. Goal <strong style="color:${C.peach};">${t.goalPct}%</strong>.</p>` : ""}
<div style="border-top:1px solid ${C.navy2};margin:18px 0 16px;font-size:1px;line-height:1px;">&nbsp;</div>
${small("What to do now")}
${w.todo.map((x, i) => `<p style="margin:${i ? 14 : 2}px 0 0;font-size:18px;line-height:1.4;font-weight:700;color:#ffffff;">${esc(x.title)}</p><p style="margin:2px 0 0;font-size:16px;line-height:1.5;color:#ffffff;">${esc(x.line)}</p>`).join("")}
</td></tr>`;

  const body = [
    section("Last 7 days", `${w.score ? `<p style="margin:0 0 6px;font-size:16px;line-height:1.5;color:${C.navy};">Score <strong>${w.score.total}</strong> out of 100. ${changeLine(w.score.change)}.</p>` : ""}${table(heads(["Habit", "You", "Status"]) + w.rows.map((r, i) => cells([{ t: r.label }, { t: r.value }, { t: r.word, c: wordColor(r.ok), b: true }], !i)).join(""))}`),
    t ? section("Muscle and weight", table(heads(["Measure", "Now", "Goal"]) + [
      ...(t.now.muscleKg != null ? [["Muscle", `${r1(t.now.muscleKg)} kg`, "Keep it"]] : []), ["Weight", `${r1(t.now.kg)} kg`, `About ${r1(t.goalKg)} kg`],
    ].map((r, i) => cells([{ t: r[0] }, { t: r[1], b: true }, { t: r[2] }], !i)).join(""))) : "",
    moved("Lifts that went up", w.ups), moved("Lifts that went down", w.downs),
    w.nights.some((n) => n.hours != null) ? section("Sleep, night by night", nightBars(w)) : "",
    w.mind || w.evenings ? section("Mind", `${w.mind ? table(heads(["Out of 5", "Before", "This week"]) + w.mind.map((m, i) => cells([{ t: m.label }, { t: m.before == null ? "–" : String(m.before) }, { t: String(m.now), b: true }], !i)).join("")) : ""}${w.evenings ? `<p style="margin:8px 0 0;font-size:16px;line-height:1.5;color:${C.navy};">Out of ${w.evenings.days} evening${w.evenings.days === 1 ? "" : "s"} logged, you enjoyed something on ${w.evenings.enjoyed}, connected with someone on ${w.evenings.connected}, spoke up on ${w.evenings.spokeUp} and handled stress on ${w.evenings.stress}.</p>` : ""}`) : "",
    w.swap ? section("One easy food swap", `<p style="margin:0;font-size:16px;line-height:1.5;color:${C.navy};">${esc(w.swap.name)} for ${esc(w.swap.swap)}.</p>`) : "",
  ].join("");

  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>Your week in Coltasi Fit</title></head>
<body style="margin:0;padding:0;background:${C.bg};">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.bg};"><tr><td align="center" style="padding:16px 8px;">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;background:#ffffff;border-radius:18px;overflow:hidden;font-family:Inter,'Helvetica Neue',Arial,sans-serif;">
<tr><td style="padding:18px 24px 16px;"><table role="presentation" cellpadding="0" cellspacing="0"><tr>
<td width="44"><img src="${APP}/icons/icon-v3-192.png" width="44" height="44" alt="" style="display:block;width:44px;height:44px;border-radius:11px;border:0;"></td>
<td style="padding-left:12px;"><h1 style="margin:0;font-size:20px;line-height:1.25;font-weight:800;color:${C.navy};">Your week${test ? " (test)" : ""}</h1><p style="margin:2px 0 0;font-size:15px;line-height:1.4;color:${C.muted};">${range}</p></td>
</tr></table></td></tr>
${hero}
${body}
<tr><td style="padding:30px 24px 28px;"><a href="${APP}/progress" style="display:block;background:${C.rust};color:#ffffff;font-size:17px;font-weight:700;text-align:center;text-decoration:none;padding:15px 22px;border-radius:14px;">Open Progress</a></td></tr>
</table>
<p style="margin:0;font-family:Arial,sans-serif;font-size:15px;line-height:1.5;color:${C.muted};padding:14px;">Sent every Sunday at 7 pm by Coltasi Fit.</p>
</td></tr></table></body></html>`;

  const text = [
    `Your week, ${range}`, "", `Am I on track? ${big}. ${v?.line ?? ""}`.trim(), ...(t ? [`Body fat ${r1(t.now.fatPct)}%, goal ${t.goalPct}%.`] : []),
    "", "What to do now", ...w.todo.map((x) => `${x.title}. ${x.line}`),
    "", "Last 7 days", ...(w.score ? [`Score ${w.score.total} out of 100. ${changeLine(w.score.change)}.`] : []), ...w.rows.map((r) => `${r.label}: ${r.value} (${r.word})`),
    ...(w.swap ? ["", `Easy food swap: ${w.swap.name} for ${w.swap.swap}.`] : []), "", `${APP}/progress`,
  ].join("\n");
  return { html, text, subject: `${test ? "[Test] " : ""}Your week: ${status}` };
}
