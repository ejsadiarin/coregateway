import { describe, expect, it } from "vitest";
import { bucketsFor, daysOf, periodName, periodsBack } from "./phone-money";
import type { Entry } from "./ledger";

const today = "2026-12-23"; // a Wednesday
const entry = (id: string, date: string, kind = "expense") => ({ id, date, kind, createdAt: `${date}T01:00:00Z` }) as Entry;

describe("periodsBack", () => {
  it("counts whole periods, by the owner's week", () => {
    expect(periodsBack("day", "2026-12-21", today, 1)).toBe(2);
    expect(periodsBack("month", "2026-10-31", today, 1)).toBe(2);
    expect(periodsBack("week", "2026-12-20", today, 1)).toBe(1);
    expect(periodsBack("week", "2026-12-20", today, 0)).toBe(0);
    expect(periodsBack("day", "2026-12-25", today, 1)).toBe(-2);
  });
});

describe("bucketsFor", () => {
  it("reads back in sets of seven, as far as corefinance goes", () => {
    expect([-1, 0, 6, 7, 13, 14].map(bucketsFor)).toEqual([7, 7, 7, 14, 14, 21]);
    expect(bucketsFor(363)).toBe(364);
    expect(bucketsFor(364)).toBeNull();
  });
});

describe("periodName", () => {
  it("names near periods in words and far ones by date", () => {
    const day = (d: string) => ({ start_date: d, end_date: d });
    expect(periodName("day", 0, day(today))).toBe("today");
    expect(periodName("day", 2, day("2026-12-21"))).toBe("on Mon 21 Dec");
    expect(periodName("week", 1, { start_date: "2026-12-14", end_date: "2026-12-20" })).toBe("last week");
    expect(periodName("month", 3, { start_date: "2026-09-01", end_date: "2026-09-30" })).toBe("in September 2026");
  });
});

describe("daysOf", () => {
  const all = [entry("a", "2026-12-21"), entry("b", today, "income"), entry("c", "2026-12-26"), entry("d", "2026-12-10")];
  it("lists a period's entries by day, newest first, leaving out days to come", () => {
    expect(daysOf(all, { start_date: "2026-12-21", end_date: "2026-12-27" }, today).map((d) => [d.date, d.entries.length])).toEqual([[today, 1], ["2026-12-21", 1]]);
  });
  it("lists what is planned when the period itself is still to come", () => {
    expect(daysOf(all, { start_date: "2026-12-26", end_date: "2026-12-26" }, today)[0].entries[0].id).toBe("c");
  });
});
