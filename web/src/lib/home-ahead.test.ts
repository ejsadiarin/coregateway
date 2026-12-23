import { describe, expect, it } from "vitest";
import type { CalendarEvent } from "./calendar-feeds";
import type { KanbanThisWeek } from "./kanban-weeks";
import type { DueToday } from "@/hooks/use-home";
import { comingUp, nextAhead, timesOf } from "./home-ahead";
import type { DueCard as DatedCard } from "./due-calendar";
import type { KanbanReminder } from "@/types/kanban";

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

  it("makes one row of reminders and a due card with one name", () => {
    const reminder = (id: string, message: string, time: string) => ({ id, message, next_fire_at: `2026-12-17T${time}:00Z` });
    const due = {
      reminders: [reminder("3", "Enlist", "11:20"), reminder("0", "Enlist", "09:30"), reminder("1", "Enlist", "10:30"), reminder("2", "enlist ", "11:00"), reminder("4", "Other", "10:45")],
      cards: [{ id: "c", board_id: "b", boardName: "Quests", title: "Enlist", due: { at: "2026-12-17T11:30:00Z" } }],
    } as unknown as DueToday;
    expect(comingUp({ date: "2026-12-17", now, clock, due })).toMatchObject([
      { when: "10:30", title: "Enlist", detail: "Reminder · again 11:00 and 11:20 · due 11:30, Quests", to: "/dashboard/kanban/b?card=c" },
      { when: "10:45", title: "Other", detail: "Reminder", to: "/dashboard/kanban/reminders" },
    ]);
    // The card comes first when it is due first, and with no time goes by its reminders'.
    const card = (d: object) => ({ reminders: [reminder("1", "Enlist", "12:00")], cards: [{ ...due.cards[0], due: d }] }) as unknown as DueToday;
    expect(comingUp({ date: "2026-12-17", now, clock, due: card({ at: "2026-12-17T11:30:00Z" }) })).toMatchObject([
      { when: "11:30", detail: "Due card, Quests · reminder 12:00" },
    ]);
    expect(comingUp({ date: "2026-12-17", now, clock, due: card({ date: "2026-12-17" }) })).toMatchObject([
      { when: "12:00", detail: "Reminder · due today, Quests" },
    ]);
  });

  it("says times briefly", () => {
    const at = ["11:00 AM", "11:20 AM", "1:00 PM", "2:00 PM"];
    const say = (n: number[]) => timesOf(n.map((i) => new Date(i)), (d) => at[d.getTime()]);
    expect([say([0]), say([0, 1]), say([0, 1, 2]), say([0, 1, 2, 3])]).toEqual([
      "11:00 AM", "11:00 and 11:20 AM", "11:00 AM, 11:20 AM and 1:00 PM", "11:00, 11:20 AM and 2 more",
    ]);
  });

  it("warns of slipping cards from Friday on", () => {
    expect(comingUp({ date: "2026-12-17", now, clock, week })).toEqual([]);
    expect(comingUp({ date: "2026-12-18", now, clock, week })).toMatchObject([
      { when: "Sun", title: "2 cards slip when the week ends", detail: "Core", warn: true },
    ]);
  });
});

describe("nextAhead", () => {
  const dated = (title: string, day: string, time: string | null, status = "todo") =>
    ({ card: { id: title, title, status }, board: { id: "b", name: "B" }, day, time, start: day }) as DatedCard;
  const ring = (message: string, next_fire_at: string | null) => ({ message, next_fire_at }) as KanbanReminder;
  const today = "2026-12-23";

  it("is the first thing after today, with its day and time", () => {
    expect(
      nextAhead({
        today,
        events: [event("Party", "2026-12-26T18:00:00+08:00", "2026-12-26T21:00:00+08:00"), event("Trip", "2026-12-22", "2026-12-27", true)],
        cards: [dated("Finished", "2026-12-24", null, "done"), dated("Rent", "2026-12-25", null), dated("Late", "2026-12-20", null)],
        reminders: [ring("Call home", "2026-12-25T00:30:00+08:00"), ring("Sent", null), ring("Tonight", "2026-12-23T21:00:00+08:00")],
      }),
    ).toEqual({ title: "Call home", day: "2026-12-25", time: "00:30" });
  });

  it("gives a whole-day thing no time, and is nothing when nothing is ahead", () => {
    expect(nextAhead({ today, events: [event("Holiday", "2026-12-25", "2026-12-26", true)] })).toEqual({ title: "Holiday", day: "2026-12-25", time: null });
    expect(nextAhead({ today })).toBeUndefined();
  });
});
