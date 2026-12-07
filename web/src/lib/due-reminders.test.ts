import { describe, expect, it } from "vitest";
import { dayPresets, describeOffset, fits, reminderAt, sameOffset, timedPresets } from "@/lib/due-reminders";

describe("reminderAt", () => {
  const timed = { kind: "at" as const, value: "2026-12-08T10:00" };
  const day = { kind: "date" as const, value: "2026-12-08" };

  it("counts back from a timed due in minutes", () => {
    expect(timedPresets.map((o) => reminderAt(timed, o))).toEqual([
      "2026-12-08T10:00",
      "2026-12-08T09:50",
      "2026-12-08T09:30",
      "2026-12-08T09:00",
      "2026-12-07T10:00",
    ]);
  });

  it("puts a day's due reminders on a day at a time", () => {
    expect(dayPresets.map((o) => reminderAt(day, o))).toEqual([
      "2026-12-08T09:00",
      "2026-12-07T09:00",
      "2026-12-07T17:00",
      "2026-12-01T09:00",
    ]);
  });

  it("crosses months and years", () => {
    expect(reminderAt({ kind: "at", value: "2027-01-01T00:15" }, { minutes: 30 })).toBe("2026-12-31T23:45");
    expect(reminderAt({ kind: "date", value: "2027-03-01" }, { days: 1, time: "08:00" })).toBe("2027-02-28T08:00");
  });

  it("refuses an offset of the other kind", () => {
    expect(reminderAt(day, { minutes: 10 })).toBeNull();
    expect(reminderAt(timed, { days: 1, time: "09:00" })).toBeNull();
    expect(fits(timed, { minutes: 0 })).toBe(true);
  });
});

describe("describeOffset", () => {
  it("names offsets as a calendar does", () => {
    expect(timedPresets.map(describeOffset)).toEqual([
      "At due",
      "10 minutes before",
      "30 minutes before",
      "1 hour before",
      "1 day before",
    ]);
    expect(dayPresets.map(describeOffset)).toEqual([
      "On the day at 09:00",
      "The day before at 09:00",
      "The day before at 17:00",
      "1 week before at 09:00",
    ]);
    expect(describeOffset({ minutes: 1 })).toBe("1 minute before");
    expect(describeOffset({ minutes: 120 })).toBe("2 hours before");
    expect(describeOffset({ minutes: 20160 })).toBe("2 weeks before");
    expect(describeOffset({ days: 3, time: "07:30" })).toBe("3 days before at 07:30");
  });
});

describe("sameOffset", () => {
  it("tells duplicates apart from different offsets", () => {
    expect(sameOffset({ minutes: 10 }, { minutes: 10 })).toBe(true);
    expect(sameOffset({ minutes: 10 }, { minutes: 30 })).toBe(false);
    expect(sameOffset({ days: 1, time: "09:00" }, { days: 1, time: "09:00" })).toBe(true);
    expect(sameOffset({ days: 1, time: "09:00" }, { days: 1, time: "17:00" })).toBe(false);
    expect(sameOffset({ minutes: 0 }, { days: 0, time: "09:00" })).toBe(false);
  });
});
