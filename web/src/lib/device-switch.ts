import { useSyncExternalStore } from "react";

// deviceSwitch is a setting that is on until switched off, kept on this
// device under key.
export function deviceSwitch(key: string) {
  const listeners = new Set<() => void>();
  const read = (): boolean => {
    try {
      return localStorage.getItem(key) === null;
    } catch {
      return true;
    }
  };
  return {
    use: (): boolean =>
      useSyncExternalStore((onChange) => {
        listeners.add(onChange);
        return () => void listeners.delete(onChange);
      }, read),
    save: (on: boolean): void => {
      try {
        if (on) localStorage.removeItem(key);
        else localStorage.setItem(key, "1");
      } catch {
        // Storage blocked: it stays as it was.
      }
      listeners.forEach((l) => l());
    },
  };
}
