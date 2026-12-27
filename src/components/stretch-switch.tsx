import { STRETCH_MIN } from "@/lib/warmup";

/** On/off row for stretching as well as the warm-up machine. Sits inside a card. */
export function StretchSwitch({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <div className="row" style={{ justifyContent: "space-between", gap: 12, padding: 16 }}>
      <div style={{ minWidth: 0 }}>
        <p className="ln">Stretching · {STRETCH_MIN} min</p>
        <p className="cap">As well as your warm-up</p>
      </div>
      <button type="button" className={`sw${on ? " on" : ""}`} aria-pressed={on} aria-label="Also stretch" onClick={onToggle} style={{ flexShrink: 0 }}><span /></button>
    </div>
  );
}
