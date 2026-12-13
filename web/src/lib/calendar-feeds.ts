import { apiBaseUrl } from "@/lib/api";
import { KanbanRequestError } from "@/lib/kanban";
import type { KanbanLabelColor } from "@/types/kanban";

// Calendar feeds (coreban#59): external calendars, such as Google
// calendars from any number of accounts, read into Core by their secret
// iCal address and shown read-only on the Kanban Calendar.

const calendarsUrl = `${apiBaseUrl}/api/coreban/calendars`;

export const calendarFeedsKey = ["kanban", "calendars"] as const;
export const calendarEventsKey = ["kanban", "calendars", "events"] as const;

// A feed as coreban shows it: never its address, which is a secret, only a
// hint naming it (the host, and a Google calendar's id).
export interface CalendarFeed {
  id: string;
  name: string;
  color: KanbanLabelColor | null;
  shown: boolean;
  address_hint: string;
  last_synced_at: string | null;
  last_error: string | null;
  events: number;
}

// One occurrence from a shown feed. A timed one's start and end are RFC 3339
// in the owner's zone; an all-day one's are dates, the end exclusive.
export interface CalendarEvent {
  feed_id: string;
  uid: string;
  title: string;
  location: string;
  description: string;
  // The link to join it online, empty without one (coreban#63). Older
  // servers leave it out.
  link?: string;
  all_day: boolean;
  start: string;
  end: string;
}

export interface CalendarFeedInput {
  // id names a new feed (ADR-0009): sending the same create again, after a
  // request was cut, answers with the feed it made instead of a second one.
  id?: string;
  name?: string;
  color?: KanbanLabelColor | null;
  shown?: boolean;
  address?: string;
}

async function throwIfError(res: Response, op: string): Promise<void> {
  if (res.status === 404) throw new Error("Calendar not found — it may have been removed on another device");
  if (res.status === 400 || res.status === 409) {
    const body = await res.json().catch(() => null);
    throw new KanbanRequestError(op, res.status, typeof body?.error === "string" ? body.error : "");
  }
  if (!res.ok) throw new Error(`Error ${op}: ${res.status}`);
}

const send = (method: string, body?: unknown): RequestInit => ({
  method,
  credentials: "include",
  headers: body === undefined ? undefined : { "Content-Type": "application/json" },
  body: body === undefined ? undefined : JSON.stringify(body),
});

export async function fetchCalendarFeeds(): Promise<CalendarFeed[]> {
  const res = await fetch(calendarsUrl, { credentials: "include" });
  await throwIfError(res, "fetching calendars");
  return res.json();
}

// createCalendarFeed adds a feed and fetches it once before answering, so a
// wrong address shows its last_error straight away.
export async function createCalendarFeed(input: CalendarFeedInput): Promise<CalendarFeed> {
  const res = await fetch(calendarsUrl, send("POST", input));
  await throwIfError(res, "adding the calendar");
  return res.json();
}

export async function editCalendarFeed(id: string, input: CalendarFeedInput): Promise<CalendarFeed> {
  const res = await fetch(`${calendarsUrl}/${id}`, send("PATCH", input));
  await throwIfError(res, "changing the calendar");
  return res.json();
}

export async function syncCalendarFeed(id: string): Promise<CalendarFeed> {
  const res = await fetch(`${calendarsUrl}/${id}/sync`, send("POST"));
  await throwIfError(res, "syncing the calendar");
  return res.json();
}

// revealCalendarAddress fetches one of your calendars' secret address, to
// show when you ask for it. Never cached.
export async function revealCalendarAddress(id: string): Promise<string> {
  const res = await fetch(`${calendarsUrl}/${id}/address`, { credentials: "include", cache: "no-store" });
  await throwIfError(res, "reading the address");
  const body = (await res.json()) as { address: string };
  return body.address;
}

export async function deleteCalendarFeed(id: string): Promise<void> {
  const res = await fetch(`${calendarsUrl}/${id}`, send("DELETE"));
  await throwIfError(res, "removing the calendar");
}

// fetchCalendarEvents reads the shown feeds' events on the days from..to
// (YYYY-MM-DD, inclusive, the owner's).
export async function fetchCalendarEvents(from: string, to: string): Promise<CalendarEvent[]> {
  const res = await fetch(`${calendarsUrl}/events?from=${from}&to=${to}`, { credentials: "include" });
  await throwIfError(res, "fetching calendar events");
  return res.json();
}

// The next day after a YYYY-MM-DD date.
export function nextDay(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
}

// eventDays lists the days (YYYY-MM-DD) an event falls on: an all-day one
// from its start date up to its exclusive end, a timed one from its start
// day to its end day, leaving out an end day it only reaches at midnight.
export function eventDays(e: CalendarEvent): string[] {
  const first = e.start.slice(0, 10);
  let last: string;
  if (e.all_day) {
    last = e.end;
  } else {
    const endDay = e.end.slice(0, 10);
    last = e.end.slice(11, 16) === "00:00" && endDay > first ? endDay : nextDay(endDay);
  }
  const days: string[] = [];
  // At most a year of days, whatever an event claims.
  for (let d = first; d < last && days.length < 366; d = nextDay(d)) days.push(d);
  return days.length ? days : [first];
}

// eventTime is a timed event's start (HH:MM) on day: its own start time on
// its first day, and null (all day) on a day it only continues into.
export function eventTime(e: CalendarEvent, day: string): string | null {
  if (e.all_day || e.start.slice(0, 10) !== day) return null;
  return e.start.slice(11, 16);
}

// eventsByDay maps each day to the events on it: all-day ones first, then
// by start time, then by title.
export function eventsByDay(events: CalendarEvent[]): Map<string, CalendarEvent[]> {
  const days = new Map<string, CalendarEvent[]>();
  for (const e of events) for (const d of eventDays(e)) days.set(d, [...(days.get(d) ?? []), e]);
  for (const [day, list] of days) {
    list.sort(
      (a, b) =>
        (eventTime(a, day) ?? "").localeCompare(eventTime(b, day) ?? "") || a.title.localeCompare(b.title),
    );
  }
  return days;
}
