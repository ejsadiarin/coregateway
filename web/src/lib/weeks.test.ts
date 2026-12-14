import { describe, expect, it } from "vitest";

import {
  addWeeks,
  carriedOver,
  dueInWeek,
  dueThisWeek,
  isoWeek,
  mondayOf,
  weekLabel,
  weekOptions,
  weekRange,
  weekStatus,
} from "./weeks";

describe("weeks", () => {
  it("finds the Monday of the owner's week, in their timezone", () => {
    // Sunday 6 Dec 2026, 20:00 UTC: still Sunday in UTC, Monday in Manila.
    const sundayEvening = new Date("2026-12-06T20:00:00Z");
    expect(mondayOf(sundayEvening, "UTC")).toBe("2026-11-30");
    expect(mondayOf(sundayEvening, "Asia/Manila")).toBe("2026-12-07");
    expect(mondayOf(new Date("2026-12-07T00:00:00Z"), "UTC")).toBe("2026-12-07");
  });

  it("steps whole weeks across months and years", () => {
    expect(addWeeks("2026-12-28", 1)).toBe("2027-01-04");
    expect(addWeeks("2026-12-07", -1)).toBe("2026-11-30");
  });

  it("names a week by its ISO number and its days", () => {
    expect(weekLabel("2026-12-07")).toBe("W50 · Dec 7 – 13");
    expect(weekLabel("2026-12-28")).toBe("W53 · Dec 28 – Jan 3");
    expect(weekLabel("2026-11-30")).toBe("W49 · Nov 30 – Dec 6");
  });

  it("spans Monday to Sunday, each end with its month", () => {
    expect(weekRange("2026-12-07")).toBe("Dec 7 – Dec 13");
    expect(weekRange("2026-11-30")).toBe("Nov 30 – Dec 6");
    expect(weekRange("2026-12-28")).toBe("Dec 28 – Jan 3");
  });

  it("numbers a week within its ISO year, which its Thursday is in", () => {
    expect(isoWeek("2026-11-30")).toEqual({ week: 49, year: 2026, weeks: 53 });
    expect(isoWeek("2026-12-28")).toEqual({ week: 53, year: 2026, weeks: 53 });
    expect(isoWeek("2027-01-04")).toEqual({ week: 1, year: 2027, weeks: 52 });
    // Mon 29 Dec 2025's Thursday is 1 Jan 2026: week 1 of 2026.
    expect(isoWeek("2025-12-29")).toEqual({ week: 1, year: 2026, weeks: 53 });
  });
});

describe("weekOptions", () => {
  it("offers the Backlog, this week and the eight after it, keeping a card's later week", () => {
    const got = weekOptions("2026-11-30", "2027-03-01");
    expect(got[0]).toEqual({ value: "backlog", label: "Backlog" });
    expect(got[1]).toEqual({ value: "2026-11-30", label: "This week · W49 · Nov 30 – Dec 6" });
    expect(got).toHaveLength(11);
    expect(got.at(-1)?.value).toBe("2027-03-01");
  });
});

describe("dueInWeek", () => {
  it("holds a date due from Monday to Sunday", () => {
    expect(dueInWeek({ date: "2026-12-07" }, "2026-12-07", "UTC")).toBe(true);
    expect(dueInWeek({ date: "2026-12-13" }, "2026-12-07", "UTC")).toBe(true);
    expect(dueInWeek({ date: "2026-12-14" }, "2026-12-07", "UTC")).toBe(false);
    expect(dueInWeek({ date: "2026-12-06" }, "2026-12-07", "UTC")).toBe(false);
  });

  it("reads a moment due in the owner's timezone", () => {
    // Sunday 13 Dec, 20:00 UTC is Monday 14 Dec in Manila.
    expect(dueInWeek({ at: "2026-12-13T20:00:00Z" }, "2026-12-07", "UTC")).toBe(true);
    expect(dueInWeek({ at: "2026-12-13T20:00:00Z" }, "2026-12-07", "Asia/Manila")).toBe(false);
  });
});

describe("week flags", () => {
  it("counts a card's carry-overs by the weeks it slipped out of", () => {
    expect(carriedOver({})).toBe(0);
    expect(carriedOver({ slipped: [] })).toBe(0);
    expect(carriedOver({ slipped: ["2026-11-23", "2026-11-30"] })).toBe(2);
  });

  it("flags only cards due in the week, not archived ones", () => {
    const cards = [
      { id: "in", due: { date: "2026-12-09" }, archived_at: null },
      { id: "after", due: { date: "2026-12-14" }, archived_at: null },
      { id: "none", due: null, archived_at: null },
      { id: "archived", due: { date: "2026-12-09" }, archived_at: "2026-12-01T00:00:00Z" },
    ];
    expect(dueThisWeek(cards, "2026-12-07", "UTC").map((k) => k.id)).toEqual(["in"]);
  });
});

describe("weekStatus", () => {
  // Thursday 3 December 2026, noon in Manila; the week began Monday 30 November.
  const now = new Date("2026-12-03T04:00:00Z");
  const tz = "Asia/Manila";

  it("counts the days left in the current week, today included", () => {
    expect(weekStatus("2026-11-30", now, tz)).toBe("4 days left");
  });

  it("says the last day on Sunday", () => {
    expect(weekStatus("2026-11-30", new Date("2026-12-06T04:00:00Z"), tz)).toBe("Last day");
  });

  it("says a past week ended", () => {
    expect(weekStatus("2026-11-23", now, tz)).toBe("Ended");
  });

  it("says how soon a future week starts", () => {
    expect(weekStatus("2026-12-07", now, tz)).toBe("Starts in 4 days");
    expect(weekStatus("2026-12-07", new Date("2026-12-06T04:00:00Z"), tz)).toBe("Starts tomorrow");
  });
});
