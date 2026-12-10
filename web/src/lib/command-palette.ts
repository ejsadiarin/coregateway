import { useSyncExternalStore } from "react";

// Whether the command palette (coregateway#169) is open: one palette,
// opened by Ctrl+K / ⌘K from anywhere or by the header's search button.

let open = false;
const listeners = new Set<() => void>();

export function setPaletteOpen(next: boolean): void {
  if (open === next) return;
  open = next;
  listeners.forEach((l) => l());
}

export function usePaletteOpen(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      listeners.add(onChange);
      return () => listeners.delete(onChange);
    },
    () => open,
  );
}

// isPaletteKey is Ctrl+K, or ⌘K on a Mac, with no other modifier.
export function isPaletteKey(e: Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey">): boolean {
  return (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "k";
}

// What was last picked from the palette, newest first: shown before
// anything is typed.
const RECENT_KEY = "palette:recent";
const MAX_RECENT = 5;

export function readRecent(): string[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, MAX_RECENT) : [];
  } catch {
    return [];
  }
}

export function rememberPick(id: string): void {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify([id, ...readRecent().filter((x) => x !== id)].slice(0, MAX_RECENT)));
  } catch {
    // Storage blocked: nothing remembered.
  }
}

// focusWhenThere focuses the element selector names once the screen just
// navigated to shows it, for an action that opens a screen to type in.
export function focusWhenThere(selector: string, within = 3000): void {
  const until = Date.now() + within;
  const tryIt = () => {
    const el = document.querySelector<HTMLElement>(selector);
    if (el) {
      el.focus();
      return;
    }
    if (Date.now() < until) requestAnimationFrame(tryIt);
  };
  requestAnimationFrame(tryIt);
}
