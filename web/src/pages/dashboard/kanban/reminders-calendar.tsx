import { Plus } from "lucide-react";
import type { KanbanReminder } from "@/types/kanban";
import { formatDay } from "@/lib/kanban-schedule";
import { occurrencesInMonth } from "@/lib/reminder-calendar";
import { Button } from "@/components/ui/button";
import { ReminderRow } from "@/pages/dashboard/kanban/reminder-row";
import { CalendarGrid, CalendarHeader, type DayChip } from "@/pages/dashboard/kanban/calendar-ui";
import { useCalendarNav } from "@/pages/dashboard/kanban/use-calendar-nav";

// RemindersCalendar shows a month or week of occurrences: a grid with each
// day's sends by message (coregateway#151), and the chosen day's below it.
// today is the owner's today (YYYY-MM-DD); newAt is the moment a reminder
// added on a day starts at.
export function RemindersCalendar({
  reminders,
  today,
  newAt,
  onNew,
  onEdit,
  onDelete,
}: {
  reminders: KanbanReminder[];
  today: string;
  newAt: (date: string) => string;
  onNew: (at: string) => void;
  onEdit: (r: KanbanReminder) => void;
  onDelete: (r: KanbanReminder) => void;
}) {
  const nav = useCalendarNav(today);
  const { selected } = nav;
  const year = Number(today.slice(0, 4));
  // A week can straddle two months.
  const byDay = new Map(
    [...new Set(nav.days.map((d) => d.slice(0, 7)))].flatMap((m) => [...occurrencesInMonth(reminders, m)]),
  );
  const chosen = byDay.get(selected) ?? [];

  const chips: DayChip[] = [...byDay.values()].flat().map((o) => {
    const failed = o.sent && !!o.reminder.last_delivery?.error;
    return {
      key: `${o.reminder.id}-${o.at}-${o.sent}`,
      start: o.at.slice(0, 10),
      end: o.at.slice(0, 10),
      title: o.reminder.message.split("\n").find((l) => l.trim()) ?? o.reminder.message,
      color: failed ? "var(--destructive)" : "var(--primary)",
      time: o.at.slice(11, 16),
      late: failed,
      // Sent already, or held while paused.
      quiet: o.sent || !!o.reminder.paused,
    };
  });
  const describe = (date: string) => {
    const count = byDay.get(date)?.length ?? 0;
    return count ? `, ${count} ${count === 1 ? "reminder" : "reminders"}` : "";
  };

  return (
    <div className="mt-6">
      <CalendarHeader nav={nav} today={today} />
      <CalendarGrid nav={nav} today={today} year={year} chips={chips} describe={describe} />

      <section aria-labelledby="reminders-day" className="mt-6">
        <div className="flex items-center justify-between gap-3">
          <h2 id="reminders-day" className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
            {formatDay(selected, year)}
            {selected === today && " · Today"}
          </h2>
          {/* A past day takes no new reminders: they'd be late as soon as they're made. */}
          {selected >= today && (
            <Button variant="outline" className="min-h-11" onClick={() => onNew(newAt(selected))}>
              <Plus className="h-4 w-4" aria-hidden />
              <span>
                Add<span className="sr-only"> a reminder on {formatDay(selected, year)}</span>
              </span>
            </Button>
          )}
        </div>
        {chosen.length === 0 ? (
          <p className="mt-2 border-y border-border py-6 text-sm text-muted-foreground">
            {selected < today ? "Nothing was sent this day." : "Nothing to send this day."}
          </p>
        ) : (
          <ul className="mt-2 divide-y divide-border border-y border-border">
            {chosen.map((o) => (
              <li key={`${o.reminder.id}-${o.at}-${o.sent}`}>
                <ReminderRow reminder={o.reminder} occurrence={o} onEdit={onEdit} onDelete={onDelete} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
