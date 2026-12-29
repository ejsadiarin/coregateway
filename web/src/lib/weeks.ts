import { dateFormat } from "@/lib/date-format";

// Weeks of a weekly board (coreban ADR-0008): Monday to Sunday in the
// owner's timezone, each named by its Monday ("2026-12-07").

const day = 24 * 60 * 60 * 1000;

const parse = (week: string) => new Date(`${week}T00:00:00Z`);
const format = (d: Date) => d.toISOString().slice(0, 10);

// mondayOf is the Monday of the week now falls in, in timezone tz.
export function mondayOf(now: Date, tz: string): string {
  const parts = dateFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" })
    .formatToParts(now)
    .reduce<Record<string, string>>((acc, p) => ({ ...acc, [p.type]: p.value }), {});
  const local = parse(`${parts.year}-${parts.month}-${parts.day}`);
  const back = (local.getUTCDay() + 6) % 7; // Monday 0 … Sunday 6
  return format(new Date(local.getTime() - back * day));
}

// isPastWeek tells whether week ended before current, this week; neither
// known, it isn't.
export function isPastWeek(week: string | null | undefined, current: string | undefined): boolean {
  return !!week && current !== undefined && week < current;
}

// addWeeks is the Monday n weeks after week (before, for a negative n).
export function addWeeks(week: string, n: number): string {
  return format(new Date(parse(week).getTime() + n * 7 * day));
}

// weekLabel names a week the same way everywhere: its ISO week number and
// its days, "W50 · Dec 7 – 13", "W53 · Dec 28 – Jan 3". The number is the
// one the week switcher shows (isoWeek), never a week-of-the-month count.
export function weekLabel(week: string): string {
  const start = parse(week);
  const end = new Date(start.getTime() + 6 * day);
  const mon = (d: Date) => d.toLocaleString("en-US", { month: "short", timeZone: "UTC" });
  const days =
    mon(start) === mon(end)
      ? `${mon(start)} ${start.getUTCDate()} – ${end.getUTCDate()}`
      : `${mon(start)} ${start.getUTCDate()} – ${mon(end)} ${end.getUTCDate()}`;
  return `W${isoWeek(week).week} · ${days}`;
}

// weekRange is the days a week spans, each end with its month:
// "Dec 7 – Dec 13", "Dec 28 – Jan 3".
export function weekRange(week: string): string {
  const start = parse(week);
  const end = new Date(start.getTime() + 6 * day);
  const md = (d: Date) => d.toLocaleString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  return `${md(start)} – ${md(end)}`;
}

// isoWeek numbers a week within its ISO 8601 year, the year its Thursday
// falls in, with how many weeks that year has (52 or 53).
export function isoWeek(week: string): { week: number; year: number; weeks: number } {
  const thursday = new Date(parse(week).getTime() + 3 * day);
  const year = thursday.getUTCFullYear();
  const n = (t: Date) => Math.floor((t.getTime() - Date.UTC(t.getUTCFullYear(), 0, 1)) / day / 7) + 1;
  // 28 Dec always falls in its year's last ISO week; that week's Thursday
  // numbers it.
  const dec28 = new Date(Date.UTC(year, 11, 28));
  const dec28Thursday = new Date(dec28.getTime() + (3 - ((dec28.getUTCDay() + 6) % 7)) * day);
  return { week: n(thursday), year, weeks: n(dec28Thursday) };
}

// weekOptions is what a card on a weekly board can be planned into: the
// Backlog, this week, and the weeks after it, with the card's own week
// kept when it's further out.
export function weekOptions(current: string, own: string | null | undefined): { value: string; label: string }[] {
  const weeks = Array.from({ length: 9 }, (_, i) => addWeeks(current, i));
  if (own && own > current && !weeks.includes(own)) weeks.push(own);
  return [
    { value: "backlog", label: "Backlog" },
    ...weeks.map((w) => ({ value: w, label: w === current ? `This week · ${weekLabel(w)}` : weekLabel(w) })),
  ];
}

// dueInWeek tells whether a due falls in week (Monday to Sunday in tz): a
// date due by its day, a moment by the day it is in tz.
export function dueInWeek(due: { date: string } | { at: string }, week: string, tz: string): boolean {
  if ("at" in due) return mondayOf(new Date(due.at), tz) === week;
  return due.date >= week && due.date <= addDays(week, 6);
}

const addDays = (date: string, n: number) => format(new Date(parse(date).getTime() + n * day));

// carriedOver is how many times a card has carried over: the weeks it
// slipped out of unfinished.
export const carriedOver = (card: { slipped?: string[] }) => card.slipped?.length ?? 0;

// dueThisWeek is the cards due in week, read in tz: the Backlog's that a
// week board flags as not planned.
export function dueThisWeek<T extends { due: { date: string } | { at: string } | null; archived_at: string | null }>(
  cards: T[],
  week: string,
  tz: string,
): T[] {
  return cards.filter((k) => k.due && !k.archived_at && dueInWeek(k.due, week, tz));
}

// weekStatus says where week stands against now, read in tz: the days it
// has left (today counted), its last day, that it ended, or how soon it
// starts.
export function weekStatus(week: string, now: Date, tz: string): string {
  const parts = dateFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" })
    .formatToParts(now)
    .reduce<Record<string, string>>((acc, p) => ({ ...acc, [p.type]: p.value }), {});
  const today = parse(`${parts.year}-${parts.month}-${parts.day}`).getTime();
  const start = parse(week).getTime();
  const offset = Math.round((today - start) / day); // 0 on the Monday
  if (offset > 6) return "Ended";
  if (offset < 0) return offset === -1 ? "Starts tomorrow" : `Starts in ${-offset} days`;
  const left = 7 - offset;
  return left === 1 ? "Last day" : `${left} days left`;
}
