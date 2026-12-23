"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ComponentProps } from "react";
import { PICK_COOKIE } from "@/lib/train-pick";

/** A link that also remembers the picked workout ("" forgets it). */
export function PickLink({ pick, onClick, ...props }: ComponentProps<typeof Link> & { pick: string }) {
  const router = useRouter();
  return (
    <Link
      {...props}
      onClick={(e) => {
        document.cookie = `${PICK_COOKIE}=${pick}; path=/; max-age=${pick ? 86400 : 0}; samesite=lax`;
        // Drop the saved copies of Train (kept for 60 s) so tabbing back shows the new pick.
        if (navigator.onLine) router.refresh();
        onClick?.(e);
      }}
    />
  );
}
