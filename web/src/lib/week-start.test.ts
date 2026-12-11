import { describe, expect, it, vi } from "vitest";
import { dayInWeek, getWeekStart, inWeekOrder, setWeekStart } from "@/lib/week-start";

describe("week start", () => {
  it("starts on Sunday until Monday is chosen, on this device", () => {
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
    });
    expect(getWeekStart()).toBe(0);
    setWeekStart(1);
    expect(getWeekStart()).toBe(1);
    setWeekStart(0);
    expect(getWeekStart()).toBe(0);
    vi.unstubAllGlobals();
  });

  it("counts a day into the week and orders a Sunday-first list", () => {
    // Sunday is the first day of a Sunday week and the last of a Monday one.
    expect(dayInWeek(0, 0)).toBe(0);
    expect(dayInWeek(0, 1)).toBe(6);
    expect(dayInWeek(4, 1)).toBe(3);
    expect(inWeekOrder(["S", "M", "T", "W", "T", "F", "S2"], 1)).toEqual(["M", "T", "W", "T", "F", "S2", "S"]);
    expect(inWeekOrder([1, 2, 3, 4, 5, 6, 7], 0)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });
});
