import { useSyncExternalStore } from "react";

// The phone nav is either the movable orb or the docked bottom bar; the
// owner switches by dragging one into the other. The app always opens with
// the bar: a switch to the orb lasts until it is closed (sessionStorage, so
// a reload keeps it). The mode is mirrored on <html data-mobile-nav> so CSS
// can make room for the bar only while it shows.
export type MobileNavMode = "orb" | "bar";

const KEY = "core.mobileNav";
const listeners = new Set<() => void>();

function read(): MobileNavMode {
  try {
    // Once kept for good; no longer.
    localStorage.removeItem(KEY);
    return sessionStorage.getItem(KEY) === "orb" ? "orb" : "bar";
  } catch {
    return "bar";
  }
}

let mode: MobileNavMode = typeof window === "undefined" ? "bar" : read();
if (typeof document !== "undefined") document.documentElement.dataset.mobileNav = mode;

export function setMobileNavMode(next: MobileNavMode) {
  if (next === mode) return;
  mode = next;
  document.documentElement.dataset.mobileNav = next;
  try {
    sessionStorage.setItem(KEY, next);
  } catch {
    /* storage refused: the choice lasts until a reload */
  }
  listeners.forEach((l) => l());
}

export function useMobileNavMode(): MobileNavMode {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => mode,
    () => "bar",
  );
}
