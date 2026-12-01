import { useSyncExternalStore } from "react";

// Draw's focus mode (#115): on a desktop, the editor can hide the app
// sidebar, header and footer so the canvas gets the window. The shell
// and the editor both read it; it's remembered on this device.

const KEY = "coredraw:focus";
const listeners = new Set<() => void>();

function read(): boolean {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

let focused = read();

export function setDrawFocus(next: boolean): void {
  focused = next;
  try {
    localStorage.setItem(KEY, next ? "1" : "0");
  } catch {
    // Storage blocked: kept for this visit.
  }
  for (const l of listeners) l();
}

export function useDrawFocus(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      listeners.add(onChange);
      return () => listeners.delete(onChange);
    },
    () => focused,
  );
}
