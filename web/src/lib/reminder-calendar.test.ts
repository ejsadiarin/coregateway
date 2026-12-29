import { describe, expect, it } from "vitest";
import { monthGrid, occurrenceNote, occurrencesInMonth, shiftMonth, weekGrid } from "@/lib/reminder-calendar";
import type { KanbanReminder } from "@/types/kanban";

function reminder(over: Partial<KanbanReminder>): KanbanReminder {
  return {
    id: "r",
    message: "m",
    schedule: { kind: "once", at: "2026-11-10T07:00:00+08:00" },
    next_fire_at: null,
    paused: null,
    last_delivery: null,
    card: null,
    created_at: "",
    updated_at: "",
    ...over,
  };
}

// Days of the month an occurrence falls on, with its wall time.
const days = (rs: KanbanReminder[], month: string) =>
  [...occurrencesInMonth(rs, month)].map(([day, os]) => [day, os.map((o) => `${o.reminder.id}@${o.at.slice(11)}`)]);

describe("monthGrid", () => {
  it("lays a month out Monday first, in whole weeks that run into the months beside it", () => {
    const grid = monthGrid("2026-11", 1);
    // 1 Nov 2026 is a Sunday.
    expect(grid[0]).toBe("2026-10-26");
    expect(grid[6]).toBe("2026-11-01");
    expect(grid.at(-1)).toBe("2026-12-06");
    expect(grid.length % 7).toBe(0);
    expect(grid.filter((d) => d.startsWith("2026-11"))).toHaveLength(30);
  });

  it("shows January's first days after December's last", () => {
    expect(monthGrid("2026-12", 0).slice(-3)).toEqual(["2026-12-31", "2027-01-01", "2027-01-02"]);
  });

  it("starts a Sunday month with no padding when weeks start on Sunday", () => {
    const grid = monthGrid("2026-11", 0);
    expect(grid[0]).toBe("2026-11-01");
    expect(grid.length % 7).toBe(0);
    // 1 Dec 2026 is a Tuesday.
    expect(monthGrid("2026-12", 0).slice(0, 3)).toEqual(["2026-11-29", "2026-11-30", "2026-12-01"]);
  });
});

describe("weekGrid", () => {
  it("is the Monday-first week holding the day, across a month's end", () => {
    // 1 Nov 2026 is a Sunday.
    expect(weekGrid("2026-11-01", 1)).toEqual([
      "2026-10-26",
      "2026-10-27",
      "2026-10-28",
      "2026-10-29",
      "2026-10-30",
      "2026-10-31",
      "2026-11-01",
    ]);
    expect(weekGrid("2026-11-02", 1)[0]).toBe("2026-11-02");
  });

  it("starts on the Sunday when weeks start on Sunday", () => {
    expect(weekGrid("2026-11-01", 0)[0]).toBe("2026-11-01");
    expect(weekGrid("2026-11-07", 0)).toEqual([
      "2026-11-01",
      "2026-11-02",
      "2026-11-03",
      "2026-11-04",
      "2026-11-05",
      "2026-11-06",
      "2026-11-07",
    ]);
  });
});

describe("shiftMonth", () => {
  it("moves across years", () => {
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
  });
});

describe("occurrencesInMonth", () => {
  it("puts a one-off on its day, in the owner's wall time", () => {
    const r = reminder({ next_fire_at: "2026-11-26T22:00:00+08:00", schedule: { kind: "once", at: "2026-11-26T22:00:00+08:00" } });
    expect(days([r], "2026-11")).toEqual([["2026-11-26", ["r@22:00"]]]);
    expect(days([r], "2026-12")).toEqual([]);
  });

  it("repeats a daily reminder on every day from its next send", () => {
    const r = reminder({ next_fire_at: "2026-11-28T07:00:00+08:00", schedule: { kind: "daily", time: "07:00" } });
    expect(days([r], "2026-11")).toEqual([
      ["2026-11-28", ["r@07:00"]],
      ["2026-11-29", ["r@07:00"]],
      ["2026-11-30", ["r@07:00"]],
    ]);
    expect(days([r], "2026-12")).toHaveLength(31);
    expect(days([r], "2026-10")).toEqual([]);
  });

  it("repeats a weekly reminder on its weekdays only", () => {
    const r = reminder({
      next_fire_at: "2026-11-27T19:30:00+08:00",
      schedule: { kind: "weekly", time: "19:30", weekdays: ["MO", "FR"] },
    });
    expect(days([r], "2026-12").map(([d]) => d)).toEqual([
      "2026-12-04",
      "2026-12-07",
      "2026-12-11",
      "2026-12-14",
      "2026-12-18",
      "2026-12-21",
      "2026-12-25",
      "2026-12-28",
    ]);
  });

  it("repeats an every-N-days reminder counting from its start, across months", () => {
    const r = reminder({
      next_fire_at: "2026-11-29T08:00:00+08:00",
      schedule: { kind: "every", time: "08:00", days: 3, from: "2026-11-20" },
    });
    expect(days([r], "2026-11").map(([d]) => d)).toEqual(["2026-11-29"]);
    expect(days([r], "2026-12").map(([d]) => d)).toEqual([
      "2026-12-02",
      "2026-12-05",
      "2026-12-08",
      "2026-12-11",
      "2026-12-14",
      "2026-12-17",
      "2026-12-20",
      "2026-12-23",
      "2026-12-26",
      "2026-12-29",
    ]);
  });

  it("shows only the last send on past days, and nothing it never recorded", () => {
    const r = reminder({
      next_fire_at: "2026-11-27T07:00:00+08:00",
      schedule: { kind: "daily", time: "07:00" },
      last_delivery: { at: "2026-11-26T07:00:12+08:00", late: false, error: null },
    });
    const nov = occurrencesInMonth([r], "2026-11");
    expect(nov.get("2026-11-25")).toBeUndefined();
    expect(nov.get("2026-11-26")?.map((o) => [o.at, o.sent])).toEqual([["2026-11-26T07:00", true]]);
    expect(nov.get("2026-11-27")?.map((o) => o.sent)).toEqual([false]);
  });

  it("orders a day's occurrences by time", () => {
    const a = reminder({ id: "a", next_fire_at: "2026-11-26T22:00:00+08:00" });
    const b = reminder({ id: "b", next_fire_at: "2026-11-26T08:00:00+08:00" });
    expect(days([a, b], "2026-11")).toEqual([["2026-11-26", ["b@08:00", "a@22:00"]]]);
  });
});

describe("occurrenceNote", () => {
  const delivery = { at: "2026-11-26T07:00:00+08:00", late: true, error: null };

  it("says how a past send went, even for a reminder that repeats", () => {
    const r = reminder({ next_fire_at: "2026-11-27T07:00:00+08:00", schedule: { kind: "daily", time: "07:00" }, last_delivery: delivery });
    expect(occurrenceNote({ reminder: r, at: "2026-11-26T07:00", sent: true })?.text).toBe("Sent late");
    expect(occurrenceNote({ reminder: r, at: "2026-11-27T07:00", sent: false })).toBeNull();
  });

  it("says why a coming send won't go out", () => {
    const r = reminder({ next_fire_at: "2026-11-27T07:00:00+08:00", paused: "card_completed" });
    expect(occurrenceNote({ reminder: r, at: "2026-11-27T07:00", sent: false })?.text).toBe("Quiet while its card is Done");
  });
});
