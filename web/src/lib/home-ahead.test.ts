import { describe, expect, it } from "vitest";
import type { CalendarEvent } from "./calendar-feeds";
import type { KanbanThisWeek } from "./kanban-weeks";
import type { DueToday } from "@/hooks/use-home";
import { comingUp } from "./home-ahead";

const clock = (at: Date) => at.toISOString().slice(11, 16);
const now = new Date("2026-12-17T10:00:00Z");
const event = (title: string, start: string, end: string, all_day = false): CalendarEvent => ({
  feed_id: "f", uid: title, title, location: "", description: "", all_day, start, end,
});
const week = {
  week: "2026-12-14",
  boards: [{ id: "b", name: "Core", columns: [{ cards: [
    { status: "todo", archived_at: null }, { status: "in_progress", archived_at: null },
    { status: "done", archived_at: null }, { status: "todo", archived_at: "x" },
  ] }] }],
} as unknown as KanbanThisWeek;

describe("comingUp", () => {
  it("lists what is still ahead today in order, then what has no time", () => {
    const due = {
      reminders: [{ id: "r", message: "Renew the cert", next_fire_at: "2026-12-17T11:00:00Z" }],
      cards: [{ id: "c", board_id: "b", boardName: "School", title: "Send the report", due: { date: "2026-12-17" } }],
    } as unknown as DueToday;
    const rows = comingUp({
      date: "2026-12-17", now, clock, due,
      events: [
        event("Team sync", "2026-12-17T14:00:00Z", "2026-12-17T15:00:00Z"),
        event("Over", "2026-12-17T08:00:00Z", "2026-12-17T09:00:00Z"),
        event("Under way", "2026-12-17T09:30:00Z", "2026-12-17T10:30:00Z"),
        event("Holiday", "2026-12-17", "2026-12-18", true),
      ],
    });
    expect(rows.map((r) => [r.when, r.title])).toEqual([
      ["09:30", "Under way"], ["11:00", "Renew the cert"], ["14:00", "Team sync"], ["Today", "Holiday"], ["Today", "Send the report"],
    ]);
  });

  it("warns of slipping cards from Friday on", () => {
    expect(comingUp({ date: "2026-12-17", now, clock, week })).toEqual([]);
    expect(comingUp({ date: "2026-12-18", now, clock, week })).toMatchObject([
      { when: "Sun", title: "2 cards slip when the week ends", detail: "Core", warn: true },
    ]);
  });
});
