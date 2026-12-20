import { formatWall } from "@/lib/kanban-schedule";

// Reminders before a card's due, as a calendar sets an event's
// notifications: "1 hour before", "The day before at 09:00". Each becomes a
// one-off reminder on the card at that moment, worked out here as a
// wall-clock time in the owner's timezone (coreban reads it there). It
// doesn't follow later changes to the due, as coreban's "due" reminder
// doesn't either.

// EditorDue is a card's due as an editor holds it: a day ("2026-12-08") or a
// day and time ("2026-12-08T17:30"), wall-clock in the owner's timezone, and
// the day a range starts from (before the due's day), if it is one.
export type EditorDue = { kind: "date" | "at"; value: string; start?: string };

// DueOffset is how long before the due a reminder is: minutes before a
// timed due, or whole days before a day's due at a time of day; a time on
// the day a range starts; or, picked outright, a date and time of its own
// (wall-clock, YYYY-MM-DDTHH:MM).
export type DueOffset = { minutes: number } | { days: number; time: string } | { start: string } | { at: string };

// maxNewCardReminders is how many a new card takes, as a calendar event's
// notifications.
export const maxNewCardReminders = 5;

// DEFAULT_TIME is when a day's default reminder rings: early enough to act
// on the day, late enough not to wake anyone.
export const DEFAULT_TIME = "08:00";

export const timedPresets: DueOffset[] = [
  { minutes: 0 },
  { minutes: 10 },
  { minutes: 30 },
  { minutes: 60 },
  { minutes: 1440 },
];

export const dayPresets: DueOffset[] = [
  { days: 0, time: DEFAULT_TIME },
  { days: 1, time: "09:00" },
  { days: 1, time: "17:00" },
  { days: 7, time: "09:00" },
];

// presetsFor is what the menu offers: the presets of due's kind, and for a
// range a reminder on its first day too.
export const presetsFor = (due: EditorDue): DueOffset[] => [
  ...(due.start ? [{ start: DEFAULT_TIME }] : []),
  ...(due.kind === "at" ? timedPresets : dayPresets),
];

// fits says offset is the kind due takes; a picked time fits any due, and a
// time on the start day any range.
export const fits = (due: EditorDue, offset: DueOffset): boolean => {
  if ("at" in offset) return true;
  if ("start" in offset) return !!due.start;
  return ("minutes" in offset) === (due.kind === "at");
};

export function sameOffset(a: DueOffset, b: DueOffset): boolean {
  if ("at" in a) return "at" in b && a.at === b.at;
  if ("start" in a) return "start" in b && a.start === b.start;
  if ("minutes" in a) return "minutes" in b && a.minutes === b.minutes;
  return "days" in b && a.days === b.days && a.time === b.time;
}

const plural = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"}`;

// describeOffset names an offset as a calendar would; a picked time by its
// date and time.
export function describeOffset(offset: DueOffset, currentYear = new Date().getFullYear()): string {
  if ("at" in offset) return formatWall(offset.at, currentYear);
  if ("start" in offset) return `When it starts, at ${offset.start}`;
  if ("minutes" in offset) {
    const m = offset.minutes;
    if (m === 0) return "At due";
    if (m % 10080 === 0) return `${plural(m / 10080, "week")} before`;
    if (m % 1440 === 0) return `${plural(m / 1440, "day")} before`;
    if (m % 60 === 0) return `${plural(m / 60, "hour")} before`;
    return `${plural(m, "minute")} before`;
  }
  if (offset.days === 0) return `On the day at ${offset.time}`;
  if (offset.days === 1) return `The day before at ${offset.time}`;
  if (offset.days % 7 === 0) return `${plural(offset.days / 7, "week")} before at ${offset.time}`;
  return `${plural(offset.days, "day")} before at ${offset.time}`;
}

const pad = (n: number) => String(n).padStart(2, "0");

// shift moves a wall-clock time by minutes, as wall-clock arithmetic: one
// hour before 10:00 is 09:00, whatever daylight saving does in between.
function shift(wall: string, minutes: number): string {
  const [day, time = "00:00"] = wall.split("T");
  const [y, mo, d] = day.split("-").map(Number);
  const [h, mi] = time.split(":").map(Number);
  const t = new Date(Date.UTC(y, mo - 1, d, h, mi) - minutes * 60_000);
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}T${pad(t.getUTCHours())}:${pad(t.getUTCMinutes())}`;
}

// reminderAt is the wall-clock moment (YYYY-MM-DDTHH:MM) offset before due,
// or null when the two don't fit (minutes before a day's due).
export function reminderAt(due: EditorDue, offset: DueOffset): string | null {
  if (!fits(due, offset)) return null;
  if ("at" in offset) return offset.at.slice(0, 16);
  if ("start" in offset) return `${due.start}T${offset.start}`;
  if ("minutes" in offset) return shift(due.value.slice(0, 16), offset.minutes);
  return shift(`${due.value.slice(0, 10)}T${offset.time}`, offset.days * 1440);
}

// fittingReminders are those of offsets (a template's, coregateway#230) that
// fit due, as many as a new card takes, leaving out any whose moment is at
// or before now: a template made for both a timed and a day's due gives
// each its own.
export function fittingReminders(offsets: DueOffset[], due: EditorDue, now: string): DueOffset[] {
  return offsets.filter((o) => (reminderAt(due, o) ?? "") > now).slice(0, maxNewCardReminders);
}

// defaultReminders are those a card takes when it gets its first date: at
// the due when it has a time, else on its day at DEFAULT_TIME, and on a
// range's first day at DEFAULT_TIME too. Any whose moment is at or before
// now (wall-clock, as wallNowIn gives it) is left out: it would never send.
export function defaultReminders(due: EditorDue, now: string): DueOffset[] {
  const offsets: DueOffset[] = [];
  if (due.start) offsets.push({ start: DEFAULT_TIME });
  offsets.push(due.kind === "at" ? { minutes: 0 } : { days: 0, time: DEFAULT_TIME });
  return offsets.filter((o) => (reminderAt(due, o) ?? "") > now);
}
