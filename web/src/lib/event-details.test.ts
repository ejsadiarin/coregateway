import { describe, expect, it } from "vitest";
import type { CalendarEvent } from "@/lib/calendar-feeds";
import { eventText, eventWhen, linkParts, meetingName } from "@/lib/event-details";

const ev = (e: Partial<CalendarEvent>): CalendarEvent => ({
  feed_id: "f",
  uid: "u",
  title: "T",
  location: "",
  description: "",
  link: "",
  all_day: false,
  start: "2026-12-10T13:00:00+08:00",
  end: "2026-12-10T13:30:00+08:00",
  ...e,
});

describe("eventWhen", () => {
  it("says a timed event's day and times", () => {
    expect(eventWhen(ev({}), 2026)).toBe("Thu 10 Dec · 1:00 PM – 1:30 PM");
    expect(eventWhen(ev({ end: "2026-12-11T01:00:00+08:00", start: "2026-12-10T23:00:00+08:00" }), 2026)).toBe(
      "Thu 10 Dec, 11:00 PM – Fri 11 Dec, 1:00 AM",
    );
  });

  it("says an all-day event's days, its end exclusive", () => {
    expect(eventWhen(ev({ all_day: true, start: "2026-12-17", end: "2026-12-20" }), 2026)).toBe(
      "Thu 17 Dec – Sat 19 Dec · All day",
    );
    expect(eventWhen(ev({ all_day: true, start: "2027-01-01", end: "2027-01-02" }), 2026)).toBe("Fri 1 Jan 2027 · All day");
  });
});

describe("eventText", () => {
  it("keeps a plain description's lines and opens Teams' bracketed links", () => {
    expect(eventText("Hi Tim,\n\nJoin<https://teams.microsoft.com/l/x>\n  Meeting ID: 1 ")).toBe(
      "Hi Tim,\n\nJoin https://teams.microsoft.com/l/x\nMeeting ID: 1",
    );
  });

  it("reads Google's HTML as text, keeping each link's address", () => {
    expect(
      eventText('<b>Agenda</b><br>Notes &amp; plans<br><a href="https://docs.example/x">the doc</a><ul><li>One</li></ul>'),
    ).toBe("Agenda\nNotes & plans\nthe doc (https://docs.example/x)\n• One");
  });
});

describe("linkParts", () => {
  it("splits out the links, leaving a sentence's full stop", () => {
    expect(linkParts("See https://a.example/x. Then (https://b.example)")).toEqual([
      { text: "See " },
      { text: "https://a.example/x", href: "https://a.example/x" },
      { text: ". Then (" },
      { text: "https://b.example", href: "https://b.example" },
      { text: ")" },
    ]);
  });
});

describe("meetingName", () => {
  it("names the meeting service", () => {
    expect(meetingName("https://meet.google.com/abc")).toBe("Google Meet");
    expect(meetingName("https://us02web.zoom.us/j/1")).toBe("Zoom");
    expect(meetingName("https://example.com")).toBe("");
  });
});
