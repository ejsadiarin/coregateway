import { Link, useLocation, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { memo, useEffect, useRef } from "react";
import { Bell, CalendarRange, Clock, MapPin, Repeat, Video } from "lucide-react";

import { usePageTitle } from "@/components/layout/page-title";
import { Button } from "@/components/ui/button";
import { useUserTimezone } from "@/hooks/use-user-timezone";
import {
  calendarEventsKey,
  calendarFeedsKey,
  eventDays,
  eventsByDay,
  eventTime,
  fetchCalendarEvents,
  fetchCalendarFeeds,
  type CalendarEvent,
  type CalendarFeed,
} from "@/lib/calendar-feeds";
import { byDueDay, isLate, type DueCard } from "@/lib/due-calendar";
import { eventText } from "@/lib/event-details";
import { clockLabel } from "@/lib/format";
import { fetchKanbanReminders, kanbanErrorText, remindersKey } from "@/lib/kanban";
import { occurrencesInMonth } from "@/lib/reminder-calendar";
import type { KanbanBoard, KanbanCard, KanbanDue, KanbanReminder } from "@/types/kanban";
import { CalendarTray } from "./calendar-tray";
import { useCardEdit } from "./use-kanban-queue";
import { formatDay, wallNowIn } from "@/lib/kanban-schedule";
import { cn } from "@/lib/utils";
import { feedColor, labelColor } from "./board-logic";
import { CalendarGrid, CalendarHeader, type DayChip } from "./calendar-ui";
import { useCalendarNav } from "./use-calendar-nav";
import { useAllDueCards } from "./use-all-due-cards";
import { EventDialog } from "./event-dialog";
import { BoardMark, LabelPill, StatusIcon } from "./kanban-ui";

// Calendar: every board's unarchived cards on the day they're due, a month
// at a time (coregateway#149). Cards are changed on their board; this page
// only tracks when they're due.

const cardLink = (c: DueCard) => `/dashboard/kanban/${c.board.id}?card=${encodeURIComponent(c.card.id)}`;

export default function KanbanCalendarPage() {
  usePageTitle("Calendar");
  const { cards: all, undated, loading, failed, retry } = useAllDueCards();

  return (
    <div className="pb-6">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-border px-4 py-2 md:px-6">
        <div className="flex min-w-0 items-center gap-2.5">
          <CalendarRange className="h-5 w-5 text-muted-foreground" aria-hidden />
          <h1 className="text-base font-semibold tracking-tight md:text-lg">Calendar</h1>
        </div>
      </div>

      {failed && (
        <div className="mt-4 px-4 md:px-6">
          <p className="text-sm text-destructive">{kanbanErrorText(failed, "Couldn't load every board's cards")}</p>
          <Button
            variant="outline"
            className="mt-2 min-h-11"
            onClick={retry}
          >
            Retry
          </Button>
        </div>
      )}

      <DueCalendar
        className="mt-4 px-4 md:px-6"
        cards={all}
        undated={undated}
        loading={loading}
        showBoard
        showFeeds
        reminders={() => true}
      />
    </div>
  );
}

// DueCalendar is a month of due cards: a grid with each day's cards, and
// the chosen day's listed below it. A card opens through onOpen, or else
// on its board; showBoard names each card's board. showFeeds adds the
// shown calendar feeds' events (coreban#59), read-only.
// Memoised: a tap that opens a card changes the page, not this.
export const DueCalendar = memo(function DueCalendar({
  cards: all,
  loading,
  showBoard,
  showFeeds,
  onOpen,
  className,
  undated,
  reminders: remindersOf,
}: {
  cards: DueCard[];
  loading?: boolean;
  showBoard?: boolean;
  showFeeds?: boolean;
  onOpen?: (c: DueCard) => void;
  className?: string;
  // The open cards with no date, for the tray beside a wide calendar.
  undated?: { card: KanbanCard; board: Pick<KanbanBoard, "id" | "name"> }[];
  // Which reminders show: one-offs as chips on their day; repeating ones
  // only in the chosen day's list, so a daily one doesn't fill every cell.
  reminders?: (r: KanbanReminder) => boolean;
}) {
  const timezone = useUserTimezone().data?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  const wallNow = wallNowIn(new Date(), timezone);
  const today = wallNow.slice(0, 10);
  const year = Number(today.slice(0, 4));
  const days = byDueDay(all);
  const nav = useCalendarNav(today);
  const { selected, first, last } = nav;

  // The calendar events on the days on show.
  const eventsQuery = useQuery({
    queryKey: [...calendarEventsKey, first, last],
    queryFn: () => fetchCalendarEvents(first, last),
    enabled: !!showFeeds,
  });
  const feedsQuery = useQuery({ queryKey: calendarFeedsKey, queryFn: fetchCalendarFeeds, enabled: !!showFeeds });
  const feeds = new Map((feedsQuery.data ?? []).map((f) => [f.id, f]));
  const eventsOn = eventsByDay(eventsQuery.data ?? []);
  const eventsShown = (eventsQuery.data ?? []).filter(
    (e) => eventDays(e).some((d) => (nav.month ? d.startsWith(nav.month) : d >= first && d <= last)),
  );

  // Reminders on the days on show: a week can straddle two months.
  const remindersQuery = useQuery({
    queryKey: remindersKey,
    queryFn: () => fetchKanbanReminders(),
    enabled: !!remindersOf,
  });
  const reminderList = remindersOf ? (remindersQuery.data ?? []).filter(remindersOf) : [];
  const occurrences = new Map(
    [...new Set(nav.grid.map((d) => d.slice(0, 7)))].flatMap((m) => [...occurrencesInMonth(reminderList, m)]),
  );
  const chosenReminders = occurrences.get(selected) ?? [];

  // Dating a card from the tray: a drop on a day, or Today.
  const editCard = useCardEdit();
  const queryClient = useQueryClient();
  const setDay = async (card: KanbanCard, day: string) => {
    const due = card.due;
    const next: KanbanDue =
      due && "at" in due ? { at: day + due.at.slice(10) } : { date: day };
    await editCard(card, { due: next }).catch(() => {});
    void queryClient.invalidateQueries({ queryKey: ["kanban", "board", card.board_id] });
  };
  const findCard = (id: string) => undated?.find((u) => u.card.id === id)?.card ?? all.find((c) => c.card.id === id)?.card;
  const openAny = (card: KanbanCard, boardId: string) => {
    const due = all.find((c) => c.card.id === card.id);
    if (onOpen && due) return onOpen(due);
    if (onOpen) return onOpen({ card, board: { id: boardId, name: "" }, day: "", time: null, start: "" });
    navigate(`/dashboard/kanban/${boardId}?card=${encodeURIComponent(card.id)}`);
  };

  // Keys, as in a calendar app: t today, j/k or arrows the next and last
  // page, m month, w week.
  const navRef = useRef(nav);
  navRef.current = nav;
  const todayRef = useRef(today);
  todayRef.current = today;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      if (document.querySelector("[role=dialog]")) return;
      const n = navRef.current;
      const act: Record<string, () => void> = {
        t: () => n.goToday(),
        j: n.next,
        k: n.prev,
        ArrowRight: n.next,
        ArrowLeft: n.prev,
        m: () => n.setMode("month"),
        w: () => n.setMode("week"),
      };
      // Arrows stay with a focused control (a day cell moves focus itself).
      if (e.key.startsWith("Arrow") && t && t !== document.body) return;
      const f = act[e.key];
      if (!f) return;
      e.preventDefault();
      f();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // A month counts its own days, not those shown beside it.
  const own = (d: string) => (nav.month ? d.startsWith(nav.month) : d >= first && d <= last);
  const shown = all.filter((c) => own(c.day));
  const late = all.filter((c) => isLate(c, wallNow));
  const chosen = days.get(selected) ?? [];
  const chosenEvents = eventsOn.get(selected) ?? [];
  // The event open in its dialog is its own history entry, so Back (a
  // phone's back gesture too) closes it and stays here.
  const location = useLocation();
  const navigate = useNavigate();
  const here = location.state as ({ calendarEvent?: string } & Record<string, unknown>) | null;
  const openKey = here?.calendarEvent;
  const openEvent = openKey ? (eventsQuery.data ?? []).find((e) => eventKey(e) === openKey) ?? null : null;
  const showEvent = (e: CalendarEvent) =>
    navigate({ pathname: location.pathname, search: location.search }, { state: { ...here, calendarEvent: eventKey(e) } });
  const closeEvent = () => navigate(-1);
  const eventColor = (e: CalendarEvent) => {
    const f = feeds.get(e.feed_id);
    return f ? feedColor(f) : "var(--muted-foreground)";
  };

  const cardSpans = new Map(all.map((c) => [c.card.id, c]));
  const coveredByCard = (r: KanbanReminder, day: string) => {
    // coreban saves a card's reminder made without a message with the
    // card's title as its message.
    const own = r.card && (!r.message.trim() || r.message.trim() === r.card.title.trim());
    const span = own ? cardSpans.get(r.card!.id) : undefined;
    return !!span && span.start <= day && day <= span.day;
  };
  // A day's chips: its cards, then its events.
  // Every chip on show: the cards due, then the events, each across its days.
  const chips: DayChip[] = [
    ...all.filter((c) => c.start <= last && c.day >= first).map((c) => ({
      key: c.card.id,
      start: c.start,
      end: c.day,
      title: c.card.title,
      color: c.card.labels[0] ? labelColor(c.card.labels[0]) : "var(--primary)",
      time: c.time,
      late: isLate(c, wallNow),
      quiet: c.card.status === "done",
      struck: c.card.status === "done",
    })),
    // One-off reminders on their day; repeating ones stay in the day's list.
    // A card's own reminder (no message but the card's title) on a day its bar already
    // covers, such as the default ones (coregateway#217), stays in the day's
    // list too, so the card's title isn't on the day twice.
    ...[...occurrences.values()]
      .flat()
      .filter((o) => o.reminder.schedule.kind === "once" && !coveredByCard(o.reminder, o.at.slice(0, 10)))
      .map((o) => ({
        key: `r-${o.reminder.id}-${o.at}`,
        start: o.at.slice(0, 10),
        end: o.at.slice(0, 10),
        title: o.reminder.message.split("\n").find((l) => l.trim()) || o.reminder.card?.title || "Reminder",
        color: "var(--chart-4)",
        time: o.at.slice(11, 16),
        quiet: o.sent || !!o.reminder.paused,
      })),
    ...(eventsQuery.data ?? []).map((e) => {
      const on = eventDays(e);
      return {
        key: `${e.feed_id}|${e.uid}|${e.start}`,
        start: on[0],
        end: on[on.length - 1],
        title: e.title,
        color: eventColor(e),
        time: eventTime(e, on[0]),
      };
    }),
  ];
  const describe = (date: string) => {
    const cards = days.get(date) ?? [];
    const due = cards.filter((c) => c.day === date);
    const running = cards.length - due.length;
    const events = eventsOn.get(date) ?? [];
    return `${due.length ? `, ${due.length} due` : ""}${running ? `, ${running} running` : ""}${
      due.some((c) => isLate(c, wallNow)) ? ", overdue" : ""
    }${events.length ? `, ${events.length} ${events.length === 1 ? "event" : "events"}` : ""}${
      occurrences.get(date)?.length ? `, ${occurrences.get(date)!.length} reminders` : ""
    }`;
  };
  const overdue = late.filter((c) => c.card.status !== "done").sort((a, b) => (a.day < b.day ? -1 : 1));

  return (
    <div className={cn(undated && "xl:grid xl:grid-cols-[minmax(0,1fr)_17rem] xl:gap-8", className)}>
      <div className="min-w-0">
      <CalendarHeader
        nav={nav}
        today={today}
        summary={
          !loading && (
            <>
              <span>{shown.length} due</span>
              {showFeeds && eventsShown.length > 0 && (
                <>
                  <span aria-hidden className="h-3 w-px bg-border" />
                  <span>
                    {eventsShown.length} {eventsShown.length === 1 ? "event" : "events"}
                  </span>
                </>
              )}
              {late.length > 0 && (
                <>
                  <span aria-hidden className="h-3 w-px bg-border" />
                  <button
                    type="button"
                    className="min-h-11 text-destructive hover:underline md:min-h-0"
                    onClick={() => nav.setSelected(late.reduce((a, b) => (b.day < a.day ? b : a)).day)}
                  >
                    {late.length} overdue
                  </button>
                </>
              )}
            </>
          )
        }
      />

      <CalendarGrid
        nav={nav}
        today={today}
        year={year}
        loading={loading}
        chips={chips}
        describe={describe}
        onDropCard={(date, id) => {
          const card = findCard(id);
          if (card) void setDay(card, date);
        }}
      />

      <section aria-labelledby="calendar-day" className="mt-6">
        <h2 id="calendar-day" className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
          {formatDay(selected, year)}
          {selected === today && " · Today"}
        </h2>
        {chosen.length === 0 && chosenEvents.length === 0 && chosenReminders.length === 0 ? (
          <p className="mt-2 border-y border-border py-6 text-sm text-muted-foreground">
            {showFeeds ? "Nothing due and no events this day." : "Nothing due this day."}
          </p>
        ) : chosen.length === 0 ? null : (
          <ul className="mt-2 divide-y divide-border border-y border-border" aria-label={`Due ${formatDay(selected, year)}`}>
            {chosen.map((c) => (
              <li key={c.card.id}>
                <DueRow due={c} late={isLate(c, wallNow)} showBoard={showBoard} onOpen={onOpen} />
              </li>
            ))}
          </ul>
        )}
        {chosenEvents.length > 0 && (
          <ul
            className={cn("divide-y divide-border border-b border-border", chosen.length === 0 && "mt-2 border-t")}
            aria-label={`Events ${formatDay(selected, year)}`}
          >
            {chosenEvents.map((e) => (
              <li key={eventKey(e)}>
                <EventRow event={e} day={selected} feed={feeds.get(e.feed_id)} onOpen={() => showEvent(e)} />
              </li>
            ))}
          </ul>
        )}
        {chosenReminders.length > 0 && (
          <ul
            className={cn(
              "divide-y divide-border border-b border-border",
              chosen.length === 0 && chosenEvents.length === 0 && "mt-2 border-t",
            )}
            aria-label={`Reminders ${formatDay(selected, year)}`}
          >
            {chosenReminders.map((o) => (
              <li key={`${o.reminder.id}-${o.at}`}>
                <Link
                  to="/dashboard/kanban/reminders"
                  className={cn(
                    "flex min-h-11 items-center gap-3 px-1 py-2 hover:bg-muted/40",
                    (o.sent || o.reminder.paused) && "text-muted-foreground",
                  )}
                >
                  <span className="w-12 shrink-0 font-mono text-xs tabular-nums text-muted-foreground">
                    {clockLabel(o.at.slice(11, 16))}
                  </span>
                  {o.reminder.schedule.kind === "once" ? (
                    <Bell className="h-3.5 w-3.5 shrink-0 text-[var(--chart-4)]" aria-hidden />
                  ) : (
                    <Repeat className="h-3.5 w-3.5 shrink-0 text-[var(--chart-4)]" aria-label="Repeats" />
                  )}
                  <span className="min-w-0 flex-1 truncate text-[13px]">
                    {o.reminder.message.split("\n").find((l) => l.trim()) || o.reminder.card?.title || "Reminder"}
                  </span>
                  {o.sent && <span className="shrink-0 text-[11px] text-muted-foreground">Sent</span>}
                </Link>
              </li>
            ))}
          </ul>
        )}
        {showFeeds && eventsQuery.error && (
          <p className="mt-2 text-xs text-destructive">
            {kanbanErrorText(eventsQuery.error, "Couldn't load your calendars' events")}
          </p>
        )}
      </section>
      </div>
      {undated && (
        <div className="hidden xl:block">
          <div className="sticky top-4">
            <CalendarTray
              overdue={overdue}
              undated={undated}
              year={year}
              showBoard={showBoard}
              onOpen={openAny}
              onToday={(card) => void setDay(card, today)}
              onAllToday={() => overdue.forEach((c) => void setDay(c.card, today))}
            />
          </div>
        </div>
      )}
      <EventDialog
        event={openEvent}
        feed={openEvent ? feeds.get(openEvent.feed_id) : undefined}
        year={year}
        onClose={closeEvent}
      />
    </div>
  );
});

// eventKey names one occurrence of an event.
const eventKey = (e: CalendarEvent) => `${e.feed_id}|${e.uid}|${e.start}`;

// EventRow is one calendar event on the chosen day: its time (or All
// day), title, where, and which calendar it is from. It opens the event's
// details (coregateway#159).
function EventRow({
  event: e,
  day,
  feed,
  onOpen,
}: {
  event: CalendarEvent;
  day: string;
  feed?: CalendarFeed;
  onOpen: () => void;
}) {
  const start = eventTime(e, day);
  const endsToday = !e.all_day && e.end.slice(0, 10) === day;
  const when = e.all_day || start === null ? "All day" : endsToday && e.end.slice(11, 16) !== start
    ? `${clockLabel(start)} – ${clockLabel(e.end.slice(11, 16))}`
    : clockLabel(start);
  const firstLine = eventText(e.description).split("\n").find((l) => l.trim()) ?? "";
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex min-h-11 w-full items-start gap-3 px-2 py-2.5 text-left transition-colors hover:bg-muted/60 focus-visible:bg-muted/60"
    >
      <span
        aria-hidden
        className="mt-0.5 h-4 w-1 shrink-0 rounded-full"
        style={{ backgroundColor: feed ? feedColor(feed) : "var(--muted-foreground)" }}
      />
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="break-words text-sm font-medium">{e.title}</span>
        <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1 font-mono tabular-nums">
            <Clock className="h-3 w-3" aria-hidden />
            {when}
          </span>
          {e.location && (
            <span className="inline-flex min-w-0 items-center gap-1">
              <MapPin className="h-3 w-3 shrink-0" aria-hidden />
              <span className="break-words">{e.location}</span>
            </span>
          )}
          {feed && <span>{feed.name}</span>}
        </span>
        {firstLine && <span className="truncate text-xs text-muted-foreground">{firstLine}</span>}
      </span>
      {e.link && <Video className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-label="Has a join link" />}
    </button>
  );
}

// DueRow is one card due on the chosen day: a button through onOpen, else
// a link to the card on its board.
function DueRow({
  due,
  late,
  showBoard,
  onOpen,
}: {
  due: DueCard;
  late: boolean;
  showBoard?: boolean;
  onOpen?: (c: DueCard) => void;
}) {
  const { card, board } = due;
  const rowClass =
    "flex min-h-11 w-full items-start gap-3 px-2 py-2.5 text-left transition-colors hover:bg-muted/60 focus-visible:bg-muted/60";
  const body = (
    <>
      <StatusIcon status={card.status} className="mt-0.5" />
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span
          className={cn(
            "break-words text-sm font-medium",
            card.status === "done" && "text-muted-foreground line-through",
          )}
        >
          {card.title}
        </span>
        <span className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          {showBoard && (
            <>
              <BoardMark name={board.name} className="h-4 w-4 text-[9px]" />
              <span>{board.name}</span>
            </>
          )}
          {due.start < due.day && (
            <span className="font-mono tabular-nums">
              {formatDay(due.start, Number(due.day.slice(0, 4)))} – {formatDay(due.day, Number(due.day.slice(0, 4)))}
            </span>
          )}
          {due.time && (
            <span className="inline-flex items-center gap-1 font-mono tabular-nums">
              <Clock className="h-3 w-3" aria-hidden />
              {clockLabel(due.time)}
            </span>
          )}
          {late && <span className="font-medium text-destructive">Overdue</span>}
          {card.labels.map((l) => (
            <LabelPill key={l.id} label={l} />
          ))}
        </span>
      </span>
    </>
  );
  return onOpen ? (
    <button type="button" className={rowClass} onClick={() => onOpen(due)}>
      {body}
    </button>
  ) : (
    // Its own history entry: closing the card, or Back, comes back here
    // rather than to its board.
    <Link to={cardLink(due)} state={{ cardEntry: true }} className={rowClass}>
      {body}
    </Link>
  );
}
