import { useSyncExternalStore } from "react";

// deviceValue is a short text kept on this device under key, null when unset.
export function deviceValue(key: string) {
  const listeners = new Set<() => void>();
  const read = (): string | null => {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  };
  const subscribe = (onChange: () => void) => {
    listeners.add(onChange);
    return () => void listeners.delete(onChange);
  };
  return {
    get: read,
    use: (): string | null => useSyncExternalStore(subscribe, read),
    save: (value: string | null): void => {
      try {
        if (value === null) localStorage.removeItem(key);
        else localStorage.setItem(key, value);
      } catch {
        // Storage blocked: it stays as it was.
      }
      listeners.forEach((l) => l());
    },
  };
}

// deviceSwitch is a setting that is on until switched off, kept on this
// device under key.
export function deviceSwitch(key: string) {
  const { use, save } = deviceValue(key);
  return {
    use: (): boolean => use() === null,
    save: (on: boolean): void => save(on ? null : "1"),
  };
}
