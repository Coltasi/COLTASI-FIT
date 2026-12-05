import { IconBolt, IconCapsule, IconDrop, IconFish, IconLeaf, IconMoon, IconPill, IconScoop, IconShaker } from "./icons";

type Look = { Icon: typeof IconPill; fg: string; bg: string; label: string };

/** Picks an icon and colour from the item's name, so you never have to choose one. */
export function stackLook(name: string, kind: "medication" | "supplement"): Look {
  const n = name.toLowerCase();
  if (kind === "medication") return { Icon: IconPill, fg: "#fff", bg: "var(--kingfisher)", label: "Medication" };
  if (/creatin/.test(n)) return { Icon: IconScoop, fg: "#fff", bg: "var(--ember)", label: "Powder" };
  if (/electrolyt|lmnt|salt|sodium|hydrat|potassium/.test(n)) return { Icon: IconDrop, fg: "#fff", bg: "var(--lagoon)", label: "Electrolytes" };
  if (/protein|whey|casein|collagen|shake/.test(n)) return { Icon: IconShaker, fg: "#fff", bg: "var(--navy-fill)", label: "Protein" };
  if (/omega|fish|krill|epa|dha/.test(n)) return { Icon: IconFish, fg: "#fff", bg: "#1b6f89", label: "Omega-3" };
  if (/caffeine|pre-?workout|coffee|energy/.test(n)) return { Icon: IconBolt, fg: "#fff", bg: "var(--rust)", label: "Energy" };
  if (/melatonin|sleep|glycine|theanine/.test(n)) return { Icon: IconMoon, fg: "#fff", bg: "#5b5f97", label: "Sleep" };
  if (/ashwagandha|rhodiola|herb|tea|turmeric|curcumin|ginger|green/.test(n)) return { Icon: IconLeaf, fg: "#fff", bg: "var(--jade)", label: "Herbal" };
  return { Icon: IconCapsule, fg: "#fff", bg: "var(--jade)", label: "Supplement" };
}

/** Round coloured badge with the item's icon. */
export function StackBadge({ name, kind, size = 44 }: { name: string; kind: "medication" | "supplement"; size?: number }) {
  const { Icon, fg, bg } = stackLook(name, kind);
  return (
    <span aria-hidden style={{ width: size, height: size, borderRadius: "50%", background: bg, color: fg, display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
      <Icon size={Math.round(size * 0.5)} />
    </span>
  );
}
