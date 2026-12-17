import type { CalendarEvent } from "@/lib/calendar-feeds";
import { weekdayOf } from "@/lib/daily";
import type { KanbanThisWeek } from "@/lib/kanban-weeks";
import type { DueToday } from "@/hooks/use-home";

// Coming up (coregateway#210): what is still ahead today, in order, and the
// cards that will slip when the week ends.

export interface Coming {
  key: string;
  // "14:00", "Today" or "Sun".
  when: string;
  title: string;
  detail: string;
  to: string;
  warn?: boolean;
}

// slipping counts each weekly board's cards still unfinished this week.
export function slipping(week: KanbanThisWeek | undefined): { id: string; name: string; cards: number }[] {
  return (week?.boards ?? []).flatMap((b) => {
    const cards = (b.columns ?? [])
      .flatMap((c) => c.cards ?? [])
      .filter((c) => c.status !== "done" && !c.archived_at).length;
    return cards > 0 ? [{ id: b.id, name: b.name, cards }] : [];
  });
}

const FRIDAY = 5;

export function comingUp({
  date,
  now,
  clock,
  events,
  due,
  week,
}: {
  // Today, in the owner's timezone.
  date: string;
  now: Date;
  // How a moment's time is written.
  clock: (at: Date) => string;
  events?: CalendarEvent[];
  due?: DueToday;
  week?: KanbanThisWeek;
}): Coming[] {
  const timed: (Coming & { at: number })[] = [];
  const allDay: Coming[] = [];
  const add = (row: Omit<Coming, "when">, at: Date) => timed.push({ ...row, when: clock(at), at: at.getTime() });

  (events ?? []).forEach((e, i) => {
    const row = { key: `event-${e.feed_id}-${e.uid}-${i}`, title: e.title || "Busy", detail: e.location || "Calendar", to: "/dashboard/kanban/calendar" };
    if (e.all_day) allDay.push({ ...row, when: "Today" });
    else if (new Date(e.end) > now) add(row, new Date(e.start));
  });
  for (const r of due?.reminders ?? []) {
    if (r.next_fire_at) add({ key: r.id, title: r.message, detail: "Reminder", to: "/dashboard/kanban/reminders" }, new Date(r.next_fire_at));
  }
  for (const c of due?.cards ?? []) {
    const row = { key: c.id, title: c.title, detail: `Due card, ${c.boardName}`, to: `/dashboard/kanban/${c.board_id}?card=${c.id}` };
    if (c.due && "at" in c.due) add(row, new Date(c.due.at));
    else allDay.push({ ...row, when: "Today" });
  }
  timed.sort((a, b) => a.at - b.at);

  // Earlier in the week most cards are open, and saying so helps nobody.
  const slips =
    weekdayOf(date) >= FRIDAY
      ? slipping(week).map((b) => ({
          key: `slip-${b.id}`,
          when: "Sun",
          title: b.cards === 1 ? "1 card slips when the week ends" : `${b.cards} cards slip when the week ends`,
          detail: b.name,
          to: "/dashboard/kanban/this-week",
          warn: true,
        }))
      : [];
  return [...timed.map(({ at: _, ...row }) => row), ...allDay, ...slips];
}
