/**
 * Mind, Steps, old Coach messages and Workout history open from more than one tab.
 * They keep the tab you came from lit, and Back returns there, so a tap never seems to land in another part of the app.
 */
export const TAB_ROOTS = { "/": "Today", "/train": "Train", "/food": "Food", "/progress": "Progress" } as const;
export type TabRoot = keyof typeof TAB_ROOTS;
const SHARED = ["/mind", "/steps", "/coach", "/train/history"];
const KEY = "last-tab";

export const isRoot = (path: string): path is TabRoot => path in TAB_ROOTS;
export const isShared = (path: string) => SHARED.includes(path);

export function readTab(): TabRoot | null {
  try {
    const t = sessionStorage.getItem(KEY);
    return t && isRoot(t) ? t : null;
  } catch { return null; }
}
export function rememberTab(path: string) {
  if (isRoot(path)) try { sessionStorage.setItem(KEY, path); } catch { /* storage blocked: pages fall back to their usual tab */ }
}
