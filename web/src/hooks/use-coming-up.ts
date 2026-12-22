import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { useMinute } from "@/hooks/use-clock";
import { useDueToday } from "@/hooks/use-home";
import { useToday } from "@/hooks/use-today";
import { calendarEventsKey, fetchCalendarEvents } from "@/lib/calendar-feeds";
import { CLOCK } from "@/lib/format";
import { comingUp } from "@/lib/home-ahead";
import { fetchKanbanThisWeek, thisWeekKey } from "@/lib/kanban-weeks";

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
