import Link from "next/link";
import { IconChevron } from "@/components/icons";
import type { HabitRow } from "@/lib/on-track";

const HREF: Record<HabitRow["key"], string> = {
  workouts: "/train/history", sleep: "/progress/habits?tab=sleep", protein: "/progress/habits?tab=food", calories: "/progress/habits?tab=food", steps: "/progress/habits?tab=steps",
};
const cols = { display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto 58px 18px", alignItems: "center", gap: 10 } as const;

/** The week's habits in columns: what, how much, and a word for how it went. Each row opens its own page. */
export function HabitTable({ title, first, rows, right }: { title: string; first: string; rows: HabitRow[]; right?: React.ReactNode }) {
  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", minHeight: 48 }}>
        <h2 className="sec">{title}</h2>
        {right}
      </div>
      <div className="lab" style={{ ...cols, padding: "4px 0" }} aria-hidden>
        <span>{first}</span><span>You</span><span style={{ textAlign: "right" }}>Status</span><span />
      </div>
      {rows.map((r, i) => (
        <Link key={r.key} prefetch={false} href={HREF[r.key] as never} aria-label={`${r.label}: ${r.value}, ${r.word}`}
          style={{ ...cols, minHeight: 52, fontSize: 17, color: "var(--navy)", textDecoration: "none", borderTop: i ? "1px solid var(--line-strong)" : undefined }}>
          <span style={{ fontWeight: 600 }}>{r.label}</span>
          <span style={{ whiteSpace: "nowrap" }}>{r.value}</span>
          <span style={{ textAlign: "right", fontWeight: 700, color: r.ok == null ? "var(--muted)" : r.ok ? "var(--pill-good-fg)" : "var(--bad-text)" }}>{r.word}</span>
          <IconChevron size={18} />
        </Link>
      ))}
    </div>
  );
}
