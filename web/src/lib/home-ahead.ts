import { eventDays, eventTime, type CalendarEvent } from "@/lib/calendar-feeds";
import { weekdayOf } from "@/lib/daily";
import type { DueCard as DatedCard } from "@/lib/due-calendar";
import type { KanbanThisWeek } from "@/lib/kanban-weeks";
import type { DueCard, DueToday } from "@/hooks/use-home";
import type { KanbanReminder } from "@/types/kanban";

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

// timesOf lists times, sharing an AM or PM they all have: "11:00 and 11:20 AM".
export function timesOf(at: Date[], clock: (at: Date) => string): string {
  const shown = at.slice(0, at.length > 3 ? 2 : 3).map(clock);
  const half = shown[0].match(/ [AP]M$/)?.[0];
  const said = half && shown.every((t) => t.endsWith(half)) ? shown.map((t, i) => (i < shown.length - 1 ? t.slice(0, -half.length) : t)) : shown;
  if (at.length > 3) said.push(`${at.length - 2} more`);
  return said.length > 1 ? `${said.slice(0, -1).join(", ")} and ${said.at(-1)}` : said[0];
}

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
  // Reminders of one name, and a due card of that name, are one thing to do:
  // one row at its next time, which says the others.
  const named = new Map<string, { title: string; rings: Date[]; cards: DueCard[] }>();
  const group = (title: string) => {
    const name = title.trim().toLowerCase();
    return named.get(name) ?? named.set(name, { title, rings: [], cards: [] }).get(name)!;
  };
  for (const r of due?.reminders ?? []) {
    const at = r.next_fire_at && new Date(r.next_fire_at);
    if (at && at >= now) group(r.message).rings.push(at);
  }
  for (const c of due?.cards ?? []) group(c.title).cards.push(c);

  for (const [name, { title, rings, cards }] of named) {
    rings.sort((a, b) => a.getTime() - b.getTime());
    // Two cards of one name are two things to do; the first takes the reminders.
    for (const [i, card] of (cards.length ? cards : [undefined]).entries()) {
      const mine = i === 0 ? rings : [];
      const dueAt = card?.due && "at" in card.due ? new Date(card.due.at) : undefined;
      const row = {
        key: card?.id ?? `reminder-${name}`,
        title,
        to: card ? `/dashboard/kanban/${card.board_id}?card=${card.id}` : "/dashboard/kanban/reminders",
      };
      const ringsFirst = mine.length > 0 && !(dueAt && dueAt < mine[0]);
      if (ringsFirst) {
        const again = mine.length > 1 && `again ${timesOf(mine.slice(1), clock)}`;
        const at = card && `due ${dueAt ? clock(dueAt) : "today"}, ${card.boardName}`;
        add({ ...row, detail: ["Reminder", again, at].filter(Boolean).join(" · ") }, mine[0]);
      } else {
        const detail = [`Due card, ${card!.boardName}`, mine.length > 0 && `reminder ${timesOf(mine, clock)}`].filter(Boolean).join(" · ");
        if (dueAt) add({ ...row, detail }, dueAt);
        else allDay.push({ ...row, detail, when: "Today" });
      }
    }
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

// Ahead is the first thing on a day after today: its day (YYYY-MM-DD) and
// its time (HH:MM), null when it takes the whole day.
export interface Ahead {
  title: string;
  day: string;
  time: string | null;
}

// nextAhead is what comes first after today, for a day with nothing left in
// it. Every service writes its times in the owner's timezone, so they are
// read as written. A day's timed things come before its whole-day ones, as
// in comingUp.
export function nextAhead({
  today,
  events = [],
  cards = [],
  reminders = [],
}: {
  today: string;
  events?: CalendarEvent[];
  cards?: DatedCard[];
  reminders?: KanbanReminder[];
}): Ahead | undefined {
  const all: Ahead[] = [
    ...events.map((e) => {
      const day = eventDays(e)[0];
      return { title: e.title || "Busy", day, time: eventTime(e, day) };
    }),
    ...cards.filter((c) => c.card.status !== "done").map((c) => ({ title: c.card.title, day: c.day, time: c.time })),
    ...reminders.flatMap((r) =>
      r.next_fire_at
        ? [{ title: r.message.trim() || r.card?.title || "Reminder", day: r.next_fire_at.slice(0, 10), time: r.next_fire_at.slice(11, 16) }]
        : [],
    ),
  ].filter((a) => a.day > today);
  const at = (a: Ahead) => `${a.day}T${a.time ?? "99:99"}`;
  return all.sort((a, b) => at(a).localeCompare(at(b)))[0];
}
