import { describe, expect, it } from "vitest";
import { eventDays, eventTime, eventsByDay, nextDay, type CalendarEvent } from "@/lib/calendar-feeds";

function ev(over: Partial<CalendarEvent>): CalendarEvent {
  return {
    feed_id: "f",
    uid: "u",
    title: "t",
    location: "",
    description: "",
    all_day: false,
    start: "2026-12-10T19:00:00+08:00",
    end: "2026-12-10T20:00:00+08:00",
    ...over,
  };
}

describe("nextDay", () => {
  it("crosses months and years", () => {
    expect(nextDay("2026-12-31")).toBe("2027-01-01");
    expect(nextDay("2028-02-28")).toBe("2028-02-29");
  });
});

describe("eventDays", () => {
  it("puts a timed event on its own day", () => {
    expect(eventDays(ev({}))).toEqual(["2026-12-10"]);
  });

  it("spans the days a timed event runs into, but not one it ends on at midnight", () => {
    expect(eventDays(ev({ start: "2026-12-10T22:00:00+08:00", end: "2026-12-11T01:00:00+08:00" }))).toEqual([
      "2026-12-10",
      "2026-12-11",
    ]);
    expect(eventDays(ev({ start: "2026-12-10T22:00:00+08:00", end: "2026-12-11T00:00:00+08:00" }))).toEqual([
      "2026-12-10",
    ]);
  });

  it("reads an all-day event's end as exclusive", () => {
    expect(eventDays(ev({ all_day: true, start: "2026-12-24", end: "2026-12-26" }))).toEqual([
      "2026-12-24",
      "2026-12-25",
    ]);
  });
});

describe("eventsByDay", () => {
  it("lists all-day events first, then by start time", () => {
    const days = eventsByDay([
      ev({ uid: "late", title: "Late", start: "2026-12-24T18:00:00+08:00", end: "2026-12-24T19:00:00+08:00" }),
      ev({ uid: "hol", title: "Holiday", all_day: true, start: "2026-12-24", end: "2026-12-26" }),
      ev({ uid: "early", title: "Early", start: "2026-12-24T08:00:00+08:00", end: "2026-12-24T09:00:00+08:00" }),
    ]);
    expect(days.get("2026-12-24")?.map((e) => e.uid)).toEqual(["hol", "early", "late"]);
    expect(days.get("2026-12-25")?.map((e) => e.uid)).toEqual(["hol"]);
  });

  it("shows a continuing event without its start time on the next day", () => {
    const e = ev({ start: "2026-12-10T22:00:00+08:00", end: "2026-12-11T01:00:00+08:00" });
    expect(eventTime(e, "2026-12-10")).toBe("22:00");
    expect(eventTime(e, "2026-12-11")).toBeNull();
  });
});
