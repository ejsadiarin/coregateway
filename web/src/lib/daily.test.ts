import { describe, expect, it } from "vitest";
import { addDays, dateIn, pickOfDay, seeded, weekdayOf } from "./daily";

describe("dates", () => {
  it("names weekdays as coreban does, Monday first", () => {
    expect(["2026-12-14", "2026-12-17", "2026-12-20"].map(weekdayOf)).toEqual([1, 4, 7]);
  });

  it("steps across a month and a year", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2027-03-01", -1)).toBe("2027-02-28");
  });

  it("reads the date in the owner's timezone, not the device's", () => {
    const at = new Date("2026-12-17T17:30:00Z");
    expect(dateIn("Asia/Manila", at)).toBe("2026-12-18");
    expect(dateIn("America/New_York", at)).toBe("2026-12-17");
  });
});

describe("pickOfDay", () => {
  const year = Array.from({ length: 400 }, (_, i) => addDays("2026-12-17", i));

  it.each([2, 3, 4, 6, 12])("never gives the same one of %i two days running, and uses them all", (size) => {
    const picks = year.map((d) => pickOfDay(d, size, "game"));
    expect(picks.some((p, i) => i > 0 && p === picks[i - 1])).toBe(false);
    expect(new Set(picks).size).toBe(size);
  });

  it("stays the same all day", () => {
    expect(pickOfDay("2026-12-17", 6, "sky")).toBe(pickOfDay("2026-12-17", 6, "sky"));
  });

  it("doesn't move two kinds of pick in step", () => {
    const same = year.filter((d) => pickOfDay(d, 6, "sky") === pickOfDay(d, 6, "game")).length;
    expect(same).toBeLessThan(120);
  });
});

it("seeded repeats itself", () => {
  const [a, b] = [seeded(7), seeded(7)];
  expect([a(), a(), a()]).toEqual([b(), b(), b()]);
});
