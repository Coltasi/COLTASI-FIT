import type { SVGProps } from "react";

type P = SVGProps<SVGSVGElement> & { size?: number };
const base = (size = 20): SVGProps<SVGSVGElement> => ({
  width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor",
  strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true,
});

export const IconHome = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}><path d="M4 11.5 12 4l8 7.5" /><path d="M6 10v9a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1v-9" /></svg>
);
export const IconTrain = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}><path d="M4 9v6" /><path d="M2 10v4" /><path d="M20 10v4" /><path d="M22 9v6" /><path d="M6 12h12" /><rect x="4" y="8" width="4" height="8" rx="1" /><rect x="16" y="8" width="4" height="8" rx="1" /></svg>
);
export const IconProgress = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}><path d="M4 19V5" /><path d="M4 19h16" /><path d="M7 15l4-4 3 3 5-6" /></svg>
);
export const IconCoach = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}><path d="M4 5h16v11H8l-4 4V5Z" /></svg>
);
export const IconClock = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></svg>
);
export const IconBack = ({ size, ...p }: P) => (
  <svg {...base(size)} strokeWidth={2} {...p}><path d="m15 6-6 6 6 6" /></svg>
);
export const IconChevron = ({ size = 18, ...p }: P) => (
  <svg {...base(size)} stroke="#7F8383" strokeWidth={2} {...p}><path d="m9 6 6 6-6 6" /></svg>
);
export const IconCheck = ({ size = 16, ...p }: P) => (
  <svg {...base(size)} strokeWidth={2.8} {...p}><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
);
export const IconFlame = ({ size = 16, ...p }: P) => (
  <svg {...base(size)} strokeWidth={2.2} {...p}><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.4-.5-2-1-3-1-2.1-.2-4 2-6 .5 2.5 2 4.9 4 6.5s3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.2.4-2.3 1-3a2.5 2.5 0 0 0 2.5 2.5Z" /></svg>
);
export const IconX = ({ size = 16, ...p }: P) => (
  <svg {...base(size)} strokeWidth={2.8} {...p}><path d="m6 6 12 12M18 6 6 18" /></svg>
);
export const IconSmile = ({ size = 16, ...p }: P) => (
  <svg {...base(size)} strokeWidth={2.2} {...p}><circle cx="12" cy="12" r="9" /><path d="M8 14.5s1.5 2 4 2 4-2 4-2" /><path d="M9 9.5h.01M15 9.5h.01" /></svg>
);
export const IconPlus = ({ size = 16, ...p }: P) => (
  <svg {...base(size)} strokeWidth={2.4} {...p}><path d="M12 5v14M5 12h14" /></svg>
);
export const IconMinus = ({ size = 12, ...p }: P) => (
  <svg {...base(size)} strokeWidth={3.2} {...p}><path d="M5 12h14" /></svg>
);
export const IconLock = ({ size = 18, ...p }: P) => (
  <svg {...base(size)} {...p}><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>
);
export const IconUp = ({ size = 18, ...p }: P) => (
  <svg {...base(size)} strokeWidth={2} {...p}><path d="m6 15 6-6 6 6" /></svg>
);
export const IconDown = ({ size = 18, ...p }: P) => (
  <svg {...base(size)} strokeWidth={2} {...p}><path d="m6 9 6 6 6-6" /></svg>
);
export const IconSend = ({ size = 20, ...p }: P) => (
  <svg {...base(size)} strokeWidth={2.2} {...p}><path d="M12 19V5" /><path d="m5 12 7-7 7 7" /></svg>
);
export const IconDoc = ({ size = 18, ...p }: P) => (
  <svg {...base(size)} {...p}><rect x="4" y="5" width="16" height="14" rx="2" /><path d="M8 9h8M8 13h5" /></svg>
);
export const IconGear = ({ size = 20, ...p }: P) => (
  <svg {...base(size)} {...p}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" /></svg>
);
export const IconBook = ({ size = 20, ...p }: P) => (
  <svg {...base(size)} {...p}><path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H11v16H5.5A1.5 1.5 0 0 1 4 18.5Z" /><path d="M20 5.5A1.5 1.5 0 0 0 18.5 4H13v16h5.5a1.5 1.5 0 0 0 1.5-1.5Z" /></svg>
);
export const IconPlay = ({ size = 18, ...p }: P) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden {...p}><path d="M8 5v14l11-7z" /></svg>
);
export const IconPen =({ size = 16, ...p }: P) => (
  <svg {...base(size)} {...p}><path d="M4 20h4L19 9l-4-4L4 16v4Z" /><path d="m13.5 6.5 4 4" /></svg>
);
export const IconSearch = ({ size = 20, ...p }: P) => (
  <svg {...base(size)} {...p}><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></svg>
);
export const IconFood = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}><path d="M7 3v8" /><path d="M4.5 3v5a2.5 2.5 0 0 0 5 0V3" /><path d="M7 11v10" /><path d="M17 21V3c-2.2 0-3.5 2.7-3.5 6.5S15 14 17 14" /></svg>
);
export const IconCamera = ({ size = 22, ...p }: P) => (
  <svg {...base(size)} {...p}><path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Z" /><circle cx="12" cy="13.5" r="3.5" /></svg>
);
export const IconImage = ({ size = 22, ...p }: P) => (
  <svg {...base(size)} {...p}><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="9" cy="10" r="1.8" /><path d="m21 16-5-5-9 9" /></svg>
);
export const IconGlass = ({ size = 22, ...p }: P) => (
  <svg {...base(size)} {...p}><path d="M7 3h10l-1 8a4 4 0 0 1-8 0z" /><path d="M12 15v6M8 21h8" /></svg>
);
export const IconMind = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}><circle cx="12" cy="12" r="8.5" /><path d="M8.5 13.5s1.3 2 3.5 2 3.5-2 3.5-2" /><path d="M9 9.5h.01M15 9.5h.01" /></svg>
);
/* Mind stack: one icon per kind of med or supplement. */
export const IconPill = ({ size = 22, ...p }: P) => (
  <svg {...base(size)} strokeWidth={2} {...p}><rect x="3.5" y="8.5" width="17" height="7" rx="3.5" transform="rotate(-35 12 12)" /><path d="m9.2 8 5.6 8" /></svg>
);
export const IconCapsule = ({ size = 22, ...p }: P) => (
  <svg {...base(size)} strokeWidth={2} {...p}><rect x="8.5" y="3" width="7" height="18" rx="3.5" /><path d="M8.5 12h7" /></svg>
);
export const IconScoop = ({ size = 22, ...p }: P) => (
  <svg {...base(size)} strokeWidth={2} {...p}><path d="M4 10h11a5.5 5.5 0 0 1-11 0Z" /><path d="M15 11.5 20.5 6" /><path d="M7 7.5c1-1 3-1 4 0" /></svg>
);
export const IconDrop = ({ size = 22, ...p }: P) => (
  <svg {...base(size)} strokeWidth={2} {...p}><path d="M12 3.5s6 6.4 6 10.5a6 6 0 0 1-12 0c0-4.1 6-10.5 6-10.5Z" /><path d="m12.5 10-2 3.5h3l-2 3.5" /></svg>
);
export const IconLeaf = ({ size = 22, ...p }: P) => (
  <svg {...base(size)} strokeWidth={2} {...p}><path d="M5 19c0-8 5-13 14-14 0 9-5 14-13 14" /><path d="M5 19 13 11" /></svg>
);
export const IconFish = ({ size = 22, ...p }: P) => (
  <svg {...base(size)} strokeWidth={2} {...p}><path d="M3 12c3-4.5 8-5.5 12.5-3L20 6v12l-4.5-3C11 17.5 6 16.5 3 12Z" /><path d="M8 11.5h.01" /></svg>
);
export const IconBolt = ({ size = 22, ...p }: P) => (
  <svg {...base(size)} strokeWidth={2} {...p}><path d="M13 3 5 13.5h6L10 21l8-10.5h-6L13 3Z" /></svg>
);
export const IconShaker = ({ size = 22, ...p }: P) => (
  <svg {...base(size)} strokeWidth={2} {...p}><path d="M8 4h8l-1 3H9L8 4Z" /><path d="M9 7h6l1 13H8L9 7Z" /><path d="M8.6 12h6.8" /></svg>
);
export const IconMoon = ({ size = 22, ...p }: P) => (
  <svg {...base(size)} strokeWidth={2} {...p}><path d="M19 14.5A7.5 7.5 0 0 1 9.5 5 7.5 7.5 0 1 0 19 14.5Z" /></svg>
);
/* Bottom bar (option C): each tab's own icon, drawn on a coloured tile. */
export const IconSun = ({ size = 22, ...p }: P) => (
  <svg {...base(size)} strokeWidth={2.1} {...p}><circle cx="12" cy="12" r="4.2" /><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6" /></svg>
);
export const IconKettlebell = ({ size = 22, ...p }: P) => (
  <svg {...base(size)} strokeWidth={2.1} {...p}><path d="M8.4 9.6 7.5 6.4A2.1 2.1 0 0 1 9.5 3.8h5a2.1 2.1 0 0 1 2 2.6l-.9 3.2" /><circle cx="12" cy="14.6" r="6.2" /></svg>
);
export const IconApple = ({ size = 22, ...p }: P) => (
  <svg {...base(size)} strokeWidth={2.1} {...p}><path d="M12 7.5c-2.2-1.6-7-1.2-7 4.4 0 4.6 3.2 9.4 7 8.3 3.8 1.1 7-3.7 7-8.3 0-5.6-4.8-6-7-4.4Z" /><path d="M12 7.5c0-2.2 1-3.7 3.2-4.3" /></svg>
);
export const IconTrend = ({ size = 22, ...p }: P) => (
  <svg {...base(size)} strokeWidth={2.1} {...p}><path d="M3.5 17.5 9 12l3.5 3.5L20.5 7.5" /><path d="M15 7.5h5.5V13" /></svg>
);
export const IconLotus = ({ size = 22, ...p }: P) => (
  <svg {...base(size)} strokeWidth={2.1} {...p}><path d="M12 20.5c-4.2 0-8.2-2.1-9.2-6.2 3.1-1 6.2.1 9.2 3.2 3-3.1 6.1-4.2 9.2-3.2-1 4.1-5 6.2-9.2 6.2Z" /><path d="M12 17.5c-2.3-2.2-3.2-5.6-2-9.7 1.1.6 2 1.6 2 1.6s.9-1 2-1.6c1.2 4.1.3 7.5-2 9.7Z" /></svg>
);
export const IconScale = ({ size = 22, ...p }: P) => (
  <svg {...base(size)} strokeWidth={2.1} {...p}><rect x="3.5" y="3.5" width="17" height="17" rx="4" /><path d="M8.5 9a5 5 0 0 1 7 0" /><path d="m12 9.5 1.4-1.9" /></svg>
);
export const IconShoe = ({ size = 22, ...p }: P) => (
  <svg {...base(size)} strokeWidth={2.1} {...p}><path d="M3.5 16.5V9l4 1.5L10 6l3.5 4.5 5 1.6a3 3 0 0 1 2 2.9v1.5Z" /><path d="M3.5 19.5h17" /></svg>
);
