"use client";

import { Ring, Sheet } from "@/components/sheet";
import { StretchSwitch } from "@/components/stretch-switch";
import { WarmupLength } from "@/components/warmup-length";
import type { SkipReason } from "@/lib/owed";
import { WARMUPS } from "@/lib/warmup";
import { rowBtn } from "./parts";

const SKIP_REASONS: SkipReason[] = ["sore", "equipment", "time"];

export function SkipSheet({ name, onPick, onClose }: { name: string; onPick: (r: SkipReason) => void; onClose: () => void }) {
  return (
    <Sheet title={`Skip ${name}`} onClose={onClose}>
      <p className="cap">Why? Coach will remind you to come back to it within the week.</p>
      <div className="card flat clip">
        {SKIP_REASONS.map((r) => (
          <button key={r} type="button" className="row" onClick={() => onPick(r)} style={rowBtn}>
            <span className="ln" style={{ flexGrow: 1 }}>{r === "sore" ? "Sore" : r === "equipment" ? "No equipment" : "Short on time"}</span>
          </button>
        ))}
      </div>
    </Sheet>
  );
}

export function WarmupSheet({ warmup, min, stretch, onStretch, onLength, onPick, onClose }: {
  warmup: string | null; min: number; stretch: boolean; onStretch: () => void; onLength: (m: number) => void; onPick: (v: string) => void; onClose: () => void;
}) {
  return (
    <Sheet title={`Warm-up · ${min} min`} onClose={onClose}>
      <WarmupLength value={min} onChange={onLength} />
      <div className="card flat clip">
        {WARMUPS.map(({ v, l }) => {
          const on = warmup === v;
          return (
            <button key={v} type="button" className="row" aria-pressed={on}
              onClick={() => onPick(v)}
              style={{ ...rowBtn, background: on ? "var(--tint-ember-soft)" : "transparent" }}>
              <Ring on={on} />
              <span className="ln" style={{ flexGrow: 1 }}>{l}</span>
            </button>
          );
        })}
      </div>
      {warmup !== "stretch" ? <div className="card"><StretchSwitch on={stretch} onToggle={onStretch} /></div> : null}
    </Sheet>
  );
}
