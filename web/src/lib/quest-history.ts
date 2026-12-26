import { weekdayOf } from "@/lib/daily";
import { dayOf } from "@/lib/quests";
import type { Quest, QuestSummary } from "@/types/quest";

// What the Status page draws of the last 30 days (coregateway#256).

type Days = QuestSummary["days"];
type Share = { scheduled: number; cleared: number };

// The fewest days shown, so the first weeks fill the page rather than
// huddle at its end.
export const FEWEST = 14;

// daysShown leaves out the days before the first quest, down to two weeks.
export function daysShown(days: Days): Days {
  const first = days.findIndex((d) => d.scheduled > 0);
  if (first < 0) return days.slice(-FEWEST);
  return days.slice(Math.min(first, Math.max(0, days.length - FEWEST)));
}

// totalOf is how much of what was due got cleared.
export const totalOf = (parts: Share[]): Share =>
  parts.reduce((sum, p) => ({ scheduled: sum.scheduled + p.scheduled, cleared: sum.cleared + p.cleared }), { scheduled: 0, cleared: 0 });

export const percent = (s: Share) => (s.scheduled ? Math.round((s.cleared / s.scheduled) * 100) : 0);

// weekdaysOf adds the days up by weekday, Monday first.
export function weekdaysOf(days: Days): Share[] {
  return Array.from({ length: 7 }, (_, i) => totalOf(days.filter((d) => weekdayOf(d.date) === i + 1)));
}

// historyOf is how far a quest got on each date, 0 to 1, or null on a day it
// wasn't due. Its weekdays are today's: an old change of days isn't kept.
export function historyOf(quest: Quest, dates: string[]): (number | null)[] {
  const today = dates.at(-1);
  return dates.map((date) => {
    const written = date === today ? dayOf(quest, date) : quest.recent.find((d) => d.date === date);
    const due = quest.starts_on <= date && quest.days.includes(weekdayOf(date));
    if (!due && !written?.progress) return null;
    return written ? Math.min(1, written.progress / Math.max(1, written.goal)) : 0;
  });
}
