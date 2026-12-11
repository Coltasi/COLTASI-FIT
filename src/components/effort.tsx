import { EFFORT_COLOR, EFFORT_LABEL, isEffort } from "@/lib/effort";

/** A small effort pill. */
export function EffortTag({ grade, prefix }: { grade: string | null | undefined; prefix?: string }) {
  if (!isEffort(grade)) return null;
  const c = EFFORT_COLOR[grade];
  return <span className="tag" style={{ background: c.bg, color: c.fg }}>{prefix ? `${prefix} · ` : ""}{EFFORT_LABEL[grade]}</span>;
}
