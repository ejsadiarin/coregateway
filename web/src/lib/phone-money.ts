import { differenceInCalendarDays, differenceInCalendarMonths, differenceInCalendarWeeks, format, parseISO } from "date-fns";
import { budgetPeriodTitle } from "@/lib/budget-period";
import { newestFirst, type Entry } from "@/lib/ledger";
import type { WeekStart } from "@/lib/week-start";
import type { BudgetPeriod } from "@/types/api";

// Money on a phone (coregateway#241): which bars show, what a period is
// called, and its entries by day.

// Bars on the chart at once, and the most periods back corefinance reads.
export const BARS = 7;
const FURTHEST = 366;

// periodsBack is how many periods before today's the one holding date is;
// negative for one still to come.
export function periodsBack(period: BudgetPeriod, date: string, today: string, weekStartsOn: WeekStart): number {
  const [now, then] = [parseISO(today), parseISO(date)];
  if (period === "day") return differenceInCalendarDays(now, then);
  return period === "week" ? differenceInCalendarWeeks(now, then, { weekStartsOn }) : differenceInCalendarMonths(now, then);
}

// bucketsFor is how many periods to read for the set of bars holding the one
// that many back: the set is the oldest BARS of them. Null when that is
// further back than corefinance reads.
export function bucketsFor(back: number): number | null {
  const count = (Math.floor(Math.max(0, back) / BARS) + 1) * BARS;
  return count > FURTHEST ? null : count;
}

// periodName ends a sentence: "left this week", "spent on Mon 21 Dec".
export function periodName(period: BudgetPeriod, back: number, bounds: { start_date: string; end_date: string }): string {
  if (period === "day") {
    if (back === 0) return "today";
    return back === 1 ? "yesterday" : `on ${format(parseISO(bounds.start_date), "EEE d MMM")}`;
  }
  if (back === 0) return `this ${period}`;
  if (back === 1) return `last ${period}`;
  return `in ${budgetPeriodTitle(period, bounds.start_date, bounds.end_date)}`;
}

export const barTick = (period: BudgetPeriod, start: string): string =>
  format(parseISO(start), period === "day" ? "EEE" : period === "week" ? "d MMM" : "MMM");

// daysOf is the entries from one day to another, newest first, by day. In
// a period already begun, those dated after today wait for their day:
// Coming up has them.
export function daysOf(entries: Entry[], bounds: { start_date: string; end_date: string }, today: string): { date: string; entries: Entry[] }[] {
  const last = bounds.start_date <= today && today < bounds.end_date ? today : bounds.end_date;
  const days: { date: string; entries: Entry[] }[] = [];
  for (const e of entries.filter((e) => e.date >= bounds.start_date && e.date <= last).sort(newestFirst)) {
    if (days.at(-1)?.date !== e.date) days.push({ date: e.date, entries: [] });
    days.at(-1)!.entries.push(e);
  }
  return days;
}
