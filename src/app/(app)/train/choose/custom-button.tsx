"use client";

import { useFormStatus } from "react-dom";
import { IconPlus } from "@/components/icons";

/** Disables itself on the first tap so a double tap can't start two sessions. */
export function CustomButton() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className="logtile" style={{ cursor: "pointer", textAlign: "left", fontFamily: "inherit", opacity: pending ? 0.6 : 1 }}>
      <span className="logtile-ic"><IconPlus size={22} /></span>
      <span className="logtile-t">{pending ? "Starting…" : "Custom"}</span>
      <span className="logtile-s">Blank, add lifts as you go</span>
    </button>
  );
}
