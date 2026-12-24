import { expect, it } from "vitest";
import { holidayGreeting, holidayOf } from "./holiday";
import { greetingOf } from "./sky";

it("knows Christmas and New Year, over the turn of the year, and no other day", () => {
  const id = (d: string) => holidayOf(d)?.id;
  expect(["2026-11-30", "2026-12-01", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"].map(id)).toEqual([
    undefined, "christmas", "christmas", "new-year", "new-year", undefined,
  ]);
});

it("greets on the day itself, unless every quest is cleared", () => {
  const at = (cleared: number) =>
    greetingOf({ date: "2026-12-25", time: "morning", cleared, total: 5, holiday: holidayGreeting("2026-12-25") });
  expect(at(0)).toBe("Merry Christmas");
  expect(at(5)).not.toBe("Merry Christmas");
  expect(holidayGreeting("2026-12-10")).toBeUndefined();
});
