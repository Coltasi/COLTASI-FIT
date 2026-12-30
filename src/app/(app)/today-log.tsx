import Link from "next/link";
import { IconChevron, IconSun } from "@/components/icons";

type Btn = { done: boolean; due: boolean; status: string; href?: string };

/** Today's one quick log: the check-in (morning, or evening after 17:00). Food, weigh-ins and scans live on the Log button. */
export function TodayLog({ checkin }: { checkin: Btn }) {
  return (
    <Link prefetch={false} href={(checkin.href ?? "/checkin") as never} aria-label={`Check-in: ${checkin.status}`}
      style={{
        display: "flex", alignItems: "center", gap: 14, height: 60, padding: "0 16px", borderRadius: 16,
        background: "var(--surface)", color: "var(--navy)", textDecoration: "none",
        boxShadow: checkin.due ? "inset 0 0 0 2.5px var(--rust)" : "none",
      }}>
      <IconSun size={26} />
      <span style={{ flex: 1, fontSize: 17, fontWeight: 700 }}>Check-in</span>
      <span style={{ fontSize: 17, fontWeight: 700, color: checkin.done ? "var(--good-text)" : checkin.due ? "var(--ember-text)" : "var(--muted)" }}>
        {checkin.done ? "Done ✓" : checkin.status}
      </span>
      <IconChevron />
    </Link>
  );
}
