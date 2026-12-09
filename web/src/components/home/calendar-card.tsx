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
