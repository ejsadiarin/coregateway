import { expect, it } from "vitest";
import { holidayGreeting, holidayOf } from "./holiday";
import { greetingOf } from "./sky";

it("knows each holiday's first and last day, over the turn of the year, and no other day", () => {
  const id = (d: string) => holidayOf(d)?.id;
  expect(["2026-11-30", "2026-12-01", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"].map(id)).toEqual([
    undefined, "christmas", "christmas", "new-year", "new-year", undefined,
  ]);
  expect(["2027-02-09", "2027-02-10", "2027-02-14", "2027-02-15"].map(id)).toEqual([undefined, "valentines", "valentines", undefined]);
  expect(["2027-10-24", "2027-10-25", "2027-10-31", "2027-11-01"].map(id)).toEqual([undefined, "halloween", "halloween", undefined]);
});

it("keeps a birthday, before any other holiday, and one on 29 February every year", () => {
  expect(holidayOf("2027-05-17", "05-17")?.id).toBe("birthday");
  expect(holidayOf("2027-05-18", "05-17")).toBeUndefined();
  expect(holidayOf("2027-12-25", "12-25")?.id).toBe("birthday");
  expect(holidayGreeting("2027-12-25", "12-25")).toBe("Happy birthday");
  const leapling = (d: string) => holidayOf(d, "02-29")?.id;
  expect(["2027-02-28", "2028-02-28", "2028-02-29", "2027-03-01"].map(leapling)).toEqual(["birthday", undefined, "birthday", undefined]);
});

it("greets on the day itself, unless every quest is cleared", () => {
  const at = (cleared: number) =>
    greetingOf({ date: "2026-12-25", time: "morning", cleared, total: 5, holiday: holidayGreeting("2026-12-25") });
  expect(at(0)).toBe("Merry Christmas");
  expect(at(5)).not.toBe("Merry Christmas");
  expect(holidayGreeting("2026-12-10")).toBeUndefined();
});
