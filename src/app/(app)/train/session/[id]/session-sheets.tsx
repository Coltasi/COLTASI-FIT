"use client";

import { Ring, Sheet } from "@/components/sheet";
import { WarmupLength } from "@/components/warmup-length";
import type { SkipReason } from "@/lib/owed";
import { WARMUP_LABEL, rowBtn } from "./parts";

const SKIP_REASONS: SkipReason[] = ["sore", "equipment", "time"];
const WARMUP_KEYS = Object.keys(WARMUP_LABEL);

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

export function WarmupSheet({ warmup, min, onLength, onMachine, onClose }: {
  warmup: string | null; min: number; onLength: (m: number) => void; onMachine: (k: string) => void; onClose: () => void;
}) {
  return (
    <Sheet title={`Warm-up · ${min} min`} onClose={onClose}>
      <WarmupLength value={min} onChange={onLength} />
      <div className="card flat clip">
        {WARMUP_KEYS.map((k) => {
          const on = warmup === k;
          return (
            <button key={k} type="button" className="row" aria-pressed={on}
              onClick={() => onMachine(k)}
              style={{ ...rowBtn, background: on ? "var(--tint-ember-soft)" : "transparent" }}>
              <Ring on={on} />
              <span className="ln" style={{ flexGrow: 1 }}>{WARMUP_LABEL[k]}</span>
            </button>
          );
        })}
      </div>
    </Sheet>
  );
}
