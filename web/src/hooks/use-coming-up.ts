import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { useMinute } from "@/hooks/use-clock";
import { useDueToday } from "@/hooks/use-home";
import { useToday } from "@/hooks/use-today";
import { calendarEventsKey, fetchCalendarEvents } from "@/lib/calendar-feeds";
import { CLOCK } from "@/lib/format";
import { addDays } from "@/lib/daily";
import { comingUp, nextAhead } from "@/lib/home-ahead";
import { fetchKanbanReminders, remindersKey } from "@/lib/kanban";
import { fetchKanbanThisWeek, thisWeekKey } from "@/lib/kanban-weeks";
import { useAllDueCards } from "@/pages/dashboard/kanban/use-all-due-cards";

// useComingUp is what is still ahead today, the cards about to slip, and
// which of the reads behind them failed.
export function useComingUp() {
  const date = useToday();
  const now = useMinute();
  const due = useDueToday();
  const events = useQuery({
    queryKey: [...calendarEventsKey, date, date],
    queryFn: () => fetchCalendarEvents(date, date),
    staleTime: 60_000,
    retry: false,
  });
  const week = useQuery({ queryKey: thisWeekKey, queryFn: fetchKanbanThisWeek, staleTime: 60_000, retry: false });

  const rows = comingUp({
    date,
    now,
    clock: (at) => format(at, CLOCK),
    events: events.data,
    due: due.data,
    week: week.data,
  });
  const loading = due.isLoading || events.isLoading || week.isLoading;
  const missing = [
    due.isError && !due.data && "what's due",
    events.isError && !events.data && "your calendars",
    week.isError && !week.data && "this week's cards",
  ].filter((m) => typeof m === "string");
  return { rows, loading, missing };
}

// How far ahead calendars are read for the next event.
const AHEAD_DAYS = 30;

// useNextAhead is the first thing after today (coregateway#240). The
// calendars and reminders are read only when wanted: once today has nothing
// left.
export function useNextAhead(wanted: boolean) {
  const today = useToday();
  const [from, to] = [addDays(today, 1), addDays(today, AHEAD_DAYS)];
  const events = useQuery({
    queryKey: [...calendarEventsKey, from, to],
    queryFn: () => fetchCalendarEvents(from, to),
    enabled: wanted,
    staleTime: 60_000,
    retry: false,
  });
  const reminders = useQuery({ queryKey: remindersKey, queryFn: () => fetchKanbanReminders(), enabled: wanted, staleTime: 60_000, retry: false });
  // The calendar on Home reads the same cards.
  const { cards, loading, failed } = useAllDueCards();
  return {
    next: nextAhead({ today, events: events.data, cards, reminders: reminders.data }),
    loading: loading || events.isLoading || reminders.isLoading,
    failed: !!failed || events.isError || reminders.isError,
  };
}
