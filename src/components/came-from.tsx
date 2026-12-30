"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { IconBack } from "./icons";
import { TAB_ROOTS, readTab, type TabRoot } from "@/lib/came-from";

const never = () => () => {};
/** The tab a shared page was opened from; null on the server and when nothing's known. */
export const useCameFrom = (): TabRoot | null => useSyncExternalStore(never, readTab, () => null);

/** Back button that returns to the tab you opened this page from. */
export function BackToTab({ href, label }: { href: string; label: string }) {
  const from = useCameFrom();
  const to = from ? { href: from, label: TAB_ROOTS[from] } : { href, label };
  return <Link prefetch={false} href={to.href as never} className="iconbtn" aria-label={`Back to ${to.label}`}><IconBack /></Link>;
}
