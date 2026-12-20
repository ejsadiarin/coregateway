import { describe, expect, it } from "vitest";
import {
  dayPresets,
  defaultReminders,
  fittingReminders,
  describeOffset,
  fits,
  presetsFor,
  reminderAt,
  sameOffset,
  timedPresets,
} from "@/lib/due-reminders";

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
      "2026-12-08T08:00",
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
      "On the day at 08:00",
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

describe("a picked date and time", () => {
  const pick = { at: "2026-12-09T15:30" };

  it("is its own moment, whatever the due", () => {
    expect(reminderAt({ kind: "at", value: "2026-12-08T10:00" }, pick)).toBe("2026-12-09T15:30");
    expect(reminderAt({ kind: "date", value: "2026-12-08" }, pick)).toBe("2026-12-09T15:30");
    expect(fits({ kind: "date", value: "2026-12-08" }, pick)).toBe(true);
  });

  it("is named by its date and time, and told apart from others", () => {
    expect(describeOffset(pick, 2026)).toBe("Wed 9 Dec, 3:30 PM");
    expect(sameOffset(pick, { at: "2026-12-09T15:30" })).toBe(true);
    expect(sameOffset(pick, { at: "2026-12-09T15:45" })).toBe(false);
    expect(sameOffset(pick, { minutes: 0 })).toBe(false);
    expect(sameOffset({ minutes: 0 }, pick)).toBe(false);
  });
});

describe("a range's first day", () => {
  const range = { kind: "date" as const, value: "2026-12-19", start: "2026-12-17" };

  it("takes a reminder on the day it starts", () => {
    expect(reminderAt(range, { start: "08:00" })).toBe("2026-12-17T08:00");
    expect(describeOffset({ start: "08:00" })).toBe("When it starts, at 08:00");
    expect(sameOffset({ start: "08:00" }, { start: "08:00" })).toBe(true);
    expect(sameOffset({ start: "08:00" }, { days: 0, time: "08:00" })).toBe(false);
  });

  it("only on a range", () => {
    expect(fits({ kind: "date", value: "2026-12-19" }, { start: "08:00" })).toBe(false);
    expect(presetsFor({ kind: "date", value: "2026-12-19" }).some((o) => "start" in o)).toBe(false);
    expect(presetsFor(range)[0]).toEqual({ start: "08:00" });
  });
});

describe("defaultReminders", () => {
  const before = "2026-12-01T00:00";

  it("is at the due for a timed due, 08:00 on the day for a day's", () => {
    expect(defaultReminders({ kind: "at", value: "2026-12-08T17:30" }, before)).toEqual([{ minutes: 0 }]);
    expect(defaultReminders({ kind: "date", value: "2026-12-08" }, before)).toEqual([{ days: 0, time: "08:00" }]);
  });

  it("adds 08:00 on the first day of a range", () => {
    expect(defaultReminders({ kind: "date", value: "2026-12-19", start: "2026-12-17" }, before)).toEqual([
      { start: "08:00" },
      { days: 0, time: "08:00" },
    ]);
    expect(defaultReminders({ kind: "at", value: "2026-12-19T15:00", start: "2026-12-17" }, before)).toEqual([
      { start: "08:00" },
      { minutes: 0 },
    ]);
  });

  it("leaves out a moment already passed", () => {
    expect(defaultReminders({ kind: "date", value: "2026-12-08" }, "2026-12-08T10:00")).toEqual([]);
    expect(defaultReminders({ kind: "date", value: "2026-12-19", start: "2026-12-17" }, "2026-12-17T09:00")).toEqual([
      { days: 0, time: "08:00" },
    ]);
    expect(defaultReminders({ kind: "at", value: "2026-12-08T17:30" }, "2026-12-08T17:30")).toEqual([]);
  });
});

describe("fittingReminders", () => {
  const offsets = [{ minutes: 60 }, { days: 1, time: "09:00" }, { start: "08:00" }, { minutes: 0 }];

  it("keeps a timed due's for a timed due, a day's for a day's, the start's for a range", () => {
    const now = "2026-12-01T00:00";
    expect(fittingReminders(offsets, { kind: "at", value: "2026-12-08T17:30" }, now)).toEqual([{ minutes: 60 }, { minutes: 0 }]);
    expect(fittingReminders(offsets, { kind: "date", value: "2026-12-08" }, now)).toEqual([{ days: 1, time: "09:00" }]);
    expect(fittingReminders(offsets, { kind: "date", value: "2026-12-08", start: "2026-12-06" }, now)).toEqual([
      { days: 1, time: "09:00" },
      { start: "08:00" },
    ]);
  });

  it("leaves out those already past", () => {
    expect(fittingReminders(offsets, { kind: "at", value: "2026-12-08T17:30" }, "2026-12-08T17:00")).toEqual([{ minutes: 0 }]);
  });
});
