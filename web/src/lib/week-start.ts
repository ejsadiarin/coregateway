import { useSyncExternalStore } from "react";

// Which day a week starts on (coregateway#172), kept on this device:
// Sunday unless Monday is chosen in Settings → Appearance. Calendars,
// Budget's weekly period and the weekday pickers follow it; a weekly
// Kanban board's weeks don't, being Monday to Sunday in coreban.

/** 0 for Sunday, 1 for Monday, as date-fns's weekStartsOn counts. */
export type WeekStart = 0 | 1;

const KEY = "calendar:week-start";
const listeners = new Set<() => void>();

export function getWeekStart(): WeekStart {
  try {
    return localStorage.getItem(KEY) === "monday" ? 1 : 0;
  } catch {
    return 0;
  }
}

export function setWeekStart(next: WeekStart): void {
  try {
    if (next === 1) localStorage.setItem(KEY, "monday");
    else localStorage.removeItem(KEY);
  } catch {
    // Storage blocked: the week stays as it was.
  }
  listeners.forEach((l) => l());
}

export function useWeekStart(): WeekStart {
  return useSyncExternalStore(
    (onChange) => {
      listeners.add(onChange);
      const onStorage = (e: StorageEvent) => e.key === KEY && onChange();
      window.addEventListener("storage", onStorage);
      return () => {
        listeners.delete(onChange);
        window.removeEventListener("storage", onStorage);
      };
    },
    getWeekStart,
  );
}

/** How many days into the week a day (0 Sunday … 6 Saturday) falls. */
export function dayInWeek(day: number, start: WeekStart): number {
  return (day - start + 7) % 7;
}

/** The seven of a Sunday-first list in week order. */
export function inWeekOrder<T>(sundayFirst: readonly T[], start: WeekStart): T[] {
  return [...sundayFirst.slice(start), ...sundayFirst.slice(0, start)];
}
