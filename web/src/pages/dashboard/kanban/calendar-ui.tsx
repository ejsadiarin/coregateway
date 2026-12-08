import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import { formatDay } from "@/lib/kanban-schedule";
import { cn } from "@/lib/utils";
import type { CalendarNav } from "./use-calendar-nav";

// The parts the Kanban calendars share (coregateway#151): a month or a
// week of day cells that show what's on each day by title, as Google
// Calendar does, so a schedule can be skimmed without opening each day.

const weekdayHeads = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

// CalendarHeader is a calendar's title, what's in it, the Month/Week
// switch and the way to today and back and forth.
export function CalendarHeader({ nav, today, summary }: { nav: CalendarNav; today: string; summary?: ReactNode }) {
  const unit = nav.mode === "month" ? "month" : "week";
  return (
    <div className="flex flex-wrap items-center gap-1">
      <h2 className="text-base font-semibold tracking-tight" aria-live="polite">
        {nav.title}
      </h2>
      <span className="ml-2 flex flex-1 items-center gap-2 text-xs tabular-nums text-muted-foreground">{summary}</span>
      <span className="ml-auto flex items-center gap-1 max-md:w-full">
        <span role="group" aria-label="Show" className="mr-auto flex md:mr-1 rounded-md border border-border p-0.5">
          {(["month", "week"] as const).map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={nav.mode === m}
              onClick={() => nav.setMode(m)}
              className={cn(
                "min-h-10 rounded px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground md:min-h-8",
                nav.mode === m && "bg-muted text-foreground",
              )}
            >
              {m === "month" ? "Month" : "Week"}
            </button>
          ))}
        </span>
        <Button variant="ghost" className="min-h-11" disabled={nav.selected === today} onClick={nav.goToday}>
          Today
        </Button>
        <Button variant="ghost" size="icon" className="min-h-11 min-w-11" aria-label={`Previous ${unit}`} onClick={nav.prev}>
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <Button variant="ghost" size="icon" className="min-h-11 min-w-11" aria-label={`Next ${unit}`} onClick={nav.next}>
          <ChevronRight className="h-4 w-4" />
        </Button>
      </span>
    </div>
  );
}

// A chip is one thing on a day, as its cell shows it: a title on its
// colour (a CSS colour), with a time where there's room.
export interface DayChip {
  key: string;
  title: string;
  color: string;
  time?: string | null;
  late?: boolean;
  // Done, sent or held: shown quieter.
  quiet?: boolean;
  struck?: boolean;
}

// How many chips a month's day cell shows before "+N more". A week's
// cells show them all.
const monthChips = 3;

// CalendarGrid lays out the nav's days: a month as a 7-column grid of
// cells with a few titles each; a week as one row of 7 tall cells on a
// wide screen and 7 rows on a phone, every title in full.
export function CalendarGrid({
  nav,
  today,
  year,
  loading,
  chipsOn,
  describe,
}: {
  nav: CalendarNav;
  today: string;
  year: number;
  loading?: boolean;
  chipsOn: (date: string) => DayChip[];
  // describe is what a day's button says to a screen reader beyond its date.
  describe: (date: string) => string;
}) {
  const week = nav.mode === "week";
  return (
    <div
      className={cn("mt-2 grid gap-0.5 md:gap-1", week ? "grid-cols-1 md:grid-cols-7" : "grid-cols-7", loading && "animate-pulse")}
      role="group"
      aria-label={`Days of ${nav.title}`}
      aria-busy={loading}
    >
      {weekdayHeads.map((d) => (
        <div
          key={d}
          aria-hidden
          className={cn(
            "pb-1 text-center font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground",
            week && "hidden md:block",
          )}
        >
          <span className="md:hidden">{d.charAt(0)}</span>
          <span className="hidden md:inline">{d}</span>
        </div>
      ))}
      {nav.grid.map((date, i) =>
        date ? (
          <DayCell
            key={date}
            date={date}
            chips={chipsOn(date)}
            week={week}
            today={date === today}
            past={date < today}
            selected={date === nav.selected}
            label={`${formatDay(date, year)}${describe(date)}`}
            onSelect={() => nav.setSelected(date)}
          />
        ) : (
          <div key={`pad-${i}`} aria-hidden />
        ),
      )}
    </div>
  );
}

function DayCell({
  date,
  chips,
  week,
  today,
  past,
  selected,
  label,
  onSelect,
}: {
  date: string;
  chips: DayChip[];
  week: boolean;
  today: boolean;
  past: boolean;
  selected: boolean;
  label: string;
  onSelect: () => void;
}) {
  const shown = week ? chips : chips.slice(0, monthChips);
  const more = chips.length - shown.length;
  const weekday = formatDay(date, 0).slice(0, 3);
  return (
    <button
      type="button"
      aria-pressed={selected}
      aria-label={label}
      onClick={onSelect}
      className={cn(
        "flex min-w-0 rounded-md border border-border/60 p-0.5 text-left font-mono text-sm tabular-nums transition-colors hover:bg-muted md:rounded-lg md:p-1.5",
        week
          ? "min-h-14 flex-row items-start gap-2 p-1.5 md:min-h-48 md:flex-col md:items-stretch md:gap-1"
          : "min-h-20 flex-col items-stretch gap-0.5 md:min-h-24",
        past && "text-muted-foreground",
        today && "border-primary/50 font-semibold text-primary",
        selected && "bg-primary/10 ring-2 ring-primary hover:bg-primary/15",
      )}
    >
      <span
        aria-hidden
        className={cn(
          "shrink-0 md:text-left md:text-xs",
          week ? "flex w-10 flex-col items-center leading-tight md:w-auto md:flex-row md:gap-1" : "text-center text-xs",
        )}
      >
        {week && <span className="text-[10px] uppercase tracking-[0.12em] text-muted-foreground md:hidden">{weekday}</span>}
        <span>{Number(date.slice(8))}</span>
      </span>
      <span aria-hidden className="flex min-w-0 flex-1 flex-col gap-0.5 self-stretch">
        {shown.map((c) => (
          <Chip key={c.key} chip={c} wrap={week} />
        ))}
        {more > 0 && (
          <span className="px-0.5 font-sans text-[10px] font-normal leading-tight text-muted-foreground md:px-1 md:text-[11px]">
            +{more}
            <span className="hidden md:inline"> more</span>
          </span>
        )}
      </span>
    </button>
  );
}

// Chip is one title in a day cell, cut to fit in a month and whole in a week.
function Chip({ chip: c, wrap }: { chip: DayChip; wrap: boolean }) {
  const color = c.late ? "var(--destructive)" : c.color;
  return (
    <span
      className={cn(
        "flex min-w-0 items-baseline gap-1 rounded-sm py-px pl-1 pr-0.5 font-sans text-[10px] font-normal leading-tight text-foreground md:rounded md:py-0.5 md:pr-1 md:text-[11px]",
        c.late && "text-destructive",
        c.quiet && !c.late && "text-muted-foreground",
        c.struck && "line-through",
      )}
      style={{
        backgroundColor: `color-mix(in srgb, ${color} ${c.quiet ? 8 : 18}%, transparent)`,
        boxShadow: `inset 2px 0 0 ${color}`,
      }}
    >
      {c.time && (
        <span className={cn("shrink-0 font-mono tabular-nums text-muted-foreground", !wrap && "hidden md:inline")}>
          {c.time}
        </span>
      )}
      <span className={wrap ? "min-w-0 [overflow-wrap:anywhere]" : "truncate max-md:text-clip"}>{c.title}</span>
    </span>
  );
}
