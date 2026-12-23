import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { kanbanErrorText } from "@/lib/kanban";
import { DueCalendar } from "@/pages/dashboard/kanban/calendar";
import { useAllDueCards } from "@/pages/dashboard/kanban/use-all-due-cards";

// CalendarCard is the Calendar on Home (coregateway#157), switched with the default board: every board's
// dated cards and the shown calendars' events, a month or a week at a
// time, to take in the schedule at a glance.
export function CalendarCard({ className }: { className?: string }) {
  const { cards, loading, failed } = useAllDueCards();
  return (
    <Card className={className}>
      <CardHeader className="pb-0">
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="text-sm font-medium text-muted-foreground">Calendar</CardTitle>
          <Link to="/dashboard/kanban/calendar" className="flex items-center gap-1 text-xs text-primary hover:underline">
            Open <ArrowRight className="h-3 w-3" aria-hidden />
          </Link>
        </div>
      </CardHeader>
      <CardContent>
        {failed && (
          <p className="mb-2 text-sm text-destructive">{kanbanErrorText(failed, "Couldn't load every board's cards")}</p>
        )}
        <DueCalendar cards={cards} loading={loading} showBoard showFeeds />
      </CardContent>
    </Card>
  );
}

// CalendarTile is the same calendar on a phone's Home (coregateway#240),
// with the reminders too, as on the Calendar page: a day's tap lists what
// is on it, and a sideways swipe turns the month or week.
export function CalendarTile() {
  const { cards, loading, failed } = useAllDueCards();
  return (
    <section aria-label="Calendar" className="rounded-xl border border-border bg-card px-2.5 pt-1 pb-3">
      <div className="flex items-center justify-between px-1">
        <h2 className="font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">Calendar</h2>
        <Link to="/dashboard/kanban/calendar" className="-mr-1 flex min-h-11 items-center gap-1 px-1 text-xs text-primary">
          Open <ArrowRight className="size-3" aria-hidden />
        </Link>
      </div>
      {failed && <p className="mb-2 px-1 text-sm text-destructive">{kanbanErrorText(failed, "Couldn't load every board's cards")}</p>}
      <DueCalendar cards={cards} loading={loading} showBoard showFeeds reminders={() => true} />
    </section>
  );
}
