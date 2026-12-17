import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { Link } from "react-router-dom";
import { useHour } from "@/hooks/use-clock";
import { useDueToday } from "@/hooks/use-home";
import { useToday } from "@/hooks/use-today";
import { calendarEventsKey, fetchCalendarEvents } from "@/lib/calendar-feeds";
import { comingUp } from "@/lib/home-ahead";
import { CLOCK } from "@/lib/format";
import { fetchKanbanThisWeek, thisWeekKey } from "@/lib/kanban-weeks";
import { cn } from "@/lib/utils";

const SHOWN = 6;

// ComingUp is what is still ahead today, and the cards about to slip.
export function ComingUp({ className }: { className?: string }) {
  const date = useToday();
  // Reading the hour draws this again as it turns, dropping what is over.
  useHour();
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
    now: new Date(),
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
  ].filter(Boolean);
  // A slipping card is worth saying however full the day is.
  const warned = rows.filter((r) => r.warn);
  const plain = rows.filter((r) => !r.warn);
  const shown = [...plain.slice(0, SHOWN), ...warned];
  const more = plain.length - SHOWN;

  return (
    <section className={className} aria-labelledby="coming-up-title">
      <div className="flex min-h-11 items-center gap-3">
        <h2 id="coming-up-title" className="flex-1 text-xl font-semibold tracking-tight">
          Coming up
        </h2>
        <Link to="/dashboard/kanban/calendar" className="-mr-2 inline-flex min-h-11 items-center px-2 text-sm font-medium text-primary">
          Calendar
        </Link>
      </div>
      {shown.length > 0 ? (
        <ul className="divide-y divide-border border-y border-border">
          {shown.map((r) => (
            <li key={r.key}>
              <Link to={r.to} className="flex min-h-14 items-baseline gap-4 py-2.5">
                <span className="w-16 shrink-0 font-mono text-xs tabular-nums text-muted-foreground">{r.when}</span>
                <span className="min-w-0 flex-1">
                  <span className={cn("block truncate font-medium", r.warn && "text-[var(--chart-4)]")}>{r.title}</span>
                  <span className="block truncate text-sm text-muted-foreground">{r.detail}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : loading ? (
        <div className="space-y-3 pt-2" role="status" aria-label="Loading what's coming up">
          {[0, 1].map((i) => (
            <div key={i} className="h-11 animate-pulse rounded bg-muted" />
          ))}
        </div>
      ) : (
        missing.length === 0 && <p className="py-3 text-muted-foreground">Nothing else today.</p>
      )}
      {more > 0 && <p className="pt-2 text-sm text-muted-foreground">And {more} more.</p>}
      {missing.length > 0 && <p className="pt-2 text-sm text-muted-foreground">Couldn't load {missing.join(" or ")}.</p>}
    </section>
  );
}
