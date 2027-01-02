"use client";

import { useRouter } from "next/navigation";
import type { ComponentProps } from "react";
import { EveningCheck } from "../evening-check";

/** Adds the way to yesterday's check-in, and back, to the evening screen. */
export function EveningForDay({ past, missed, ...rest }: { past: boolean; missed: boolean } & Omit<ComponentProps<typeof EveningCheck>, "other" | "onClose" | "tabs">) {
  const router = useRouter();
  const other = past ? { label: "Back to today", go: () => router.replace("/checkin/evening") }
    : missed ? { label: "Missed yesterday?", go: () => router.replace("/checkin/evening?day=yesterday") } : undefined;
  return <EveningCheck {...rest} other={other} />;
}
