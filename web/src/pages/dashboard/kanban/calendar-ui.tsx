import { useRef, useState, type CSSProperties, type ReactNode, type TouchEvent } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import { hiddenPerDay, layoutWeek, type Span } from "@/lib/calendar-lanes";
import { formatDay } from "@/lib/kanban-schedule";
import { pageSwipe } from "@/lib/page-swipe";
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

// A chip is one thing on the calendar, as a day cell shows it: a title on
// its colour (a CSS colour), with a time where there's room, from its
// first day to its last (YYYY-MM-DD, inclusive; the same for one day).
export interface DayChip extends Span {
  key: string;
  title: string;
  color: string;
  time?: string | null;
  late?: boolean;
  // Done, sent or held: shown quieter.
  quiet?: boolean;
  struck?: boolean;
}

// How many lanes a month's week row shows before "+N". A week shows them all.
const monthLanes = 3;

// covers says a chip is on date.
const covers = (c: DayChip, date: string) => c.start <= date && date <= c.end;

// CalendarGrid lays out the nav's days in week rows, each chip one bar
// across the days it covers in the row (coregateway#152): a month with a
// few lanes a row, a week with all of them in one tall row. A phone's week
// is instead a list of its days, every title in full. On a touch screen a
// swipe left or right moves to the next or previous month or week
// (coregateway#154), which slides in from that side.
export function CalendarGrid({
  nav,
  today,
  year,
  loading,
  chips,
  describe,
}: {
  nav: CalendarNav;
  today: string;
  year: number;
  loading?: boolean;
  chips: DayChip[];
  // describe is what a day's button says to a screen reader beyond its date.
  describe: (date: string) => string;
}) {
  const week = nav.mode === "week";
  // Where a finger went down.
  const touch = useRef<{ x: number; y: number } | null>(null);
  // The page on show and which way it came: 1 from later, -1 from earlier,
  // 0 for the first one or a switch between month and week.
  const [page, setPage] = useState({ first: nav.first, mode: nav.mode, dir: 0 });
  if (page.first !== nav.first || page.mode !== nav.mode) {
    setPage({
      first: nav.first,
      mode: nav.mode,
      dir: page.mode !== nav.mode ? 0 : nav.first > page.first ? 1 : -1,
    });
  }
  const onTouchStart = (e: TouchEvent) => {
    const t = e.touches[0];
    touch.current = e.touches.length === 1 ? { x: t.clientX, y: t.clientY } : null;
  };
  const onTouchEnd = (e: TouchEvent) => {
    const from = touch.current;
    touch.current = null;
    const t = e.changedTouches[0];
    if (!from || !t) return;
    const go = pageSwipe(from.x, window.innerWidth, t.clientX - from.x, t.clientY - from.y);
    if (go === 1) nav.next();
    else if (go === -1) nav.prev();
  };
  const rows: (string | null)[][] = [];
  for (let i = 0; i < nav.grid.length; i += 7) rows.push(nav.grid.slice(i, i + 7));
  const day = (date: string) => ({
    today: date === today,
    past: date < today,
    selected: date === nav.selected,
    label: `${formatDay(date, year)}${describe(date)}`,
    onSelect: () => nav.setSelected(date),
  });
  return (
    <div
      className={cn("mt-2 touch-pan-y", loading && "animate-pulse")}
      role="group"
      aria-label={`Days of ${nav.title}`}
      aria-busy={loading}
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
      onTouchCancel={() => (touch.current = null)}
    >
      <div
        // A new key for each page plays its slide in from the side it came.
        key={nav.first}
        className={cn(
          page.dir !== 0 && "duration-200 animate-in fade-in-0 motion-reduce:animate-none",
          page.dir === 1 && "slide-in-from-right-8",
          page.dir === -1 && "slide-in-from-left-8",
        )}
      >
        <div className={cn("grid grid-cols-7 gap-0.5 md:gap-1", week && "hidden md:grid")}>
          {weekdayHeads.map((d) => (
            <div
              key={d}
              aria-hidden
              className="pb-1 text-center font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground"
            >
              <span className="md:hidden">{d.charAt(0)}</span>
              <span className="hidden md:inline">{d}</span>
            </div>
          ))}
        </div>
        <div className={cn("flex flex-col gap-0.5 md:gap-1", week && "hidden md:flex")}>
          {rows.map((row) => (
            <WeekRow key={row.find(Boolean)} days={row} chips={chips} lanes={week ? Infinity : monthLanes} tall={week} day={day} />
          ))}
        </div>
        {week && (
          <div className="flex flex-col gap-0.5 md:hidden">
            {nav.days.map((date) => (
              <DayRow key={date} date={date} chips={chips.filter((c) => covers(c, date))} {...day(date)} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

type DayState = { today: boolean; past: boolean; selected: boolean; label: string; onSelect: () => void };

const cellClass = (d: DayState) =>
  cn(
    "rounded-md border border-border/60 font-mono text-sm tabular-nums transition-colors hover:bg-muted md:rounded-lg",
    d.past && "text-muted-foreground",
    d.today && "border-primary/50 font-semibold text-primary",
    d.selected && "bg-primary/10 ring-2 ring-primary hover:bg-primary/15",
  );

// WeekRow is one week of day cells with its chips laid over them as bars
// in lanes. The cells are the buttons; the bars let taps through to them.
function WeekRow({
  days,
  chips,
  lanes,
  tall,
  day,
}: {
  days: (string | null)[];
  chips: DayChip[];
  lanes: number;
  tall: boolean;
  day: (date: string) => DayState;
}) {
  const segs = layoutWeek(days, chips);
  const used = Math.min(lanes, segs.reduce((n, s) => Math.max(n, s.lane + 1), 0));
  const hidden = hiddenPerDay(segs, days.length, lanes);
  const more = hidden.some((n) => n > 0);
  // The dates' row, a row per lane shown, one for "+N", then the rest.
  const rows = 1 + used + (more ? 1 : 0);
  return (
    <div
      className={cn("grid grid-cols-7 gap-x-0.5 gap-y-px md:gap-x-1 md:gap-y-0.5", tall ? "min-h-48" : "min-h-20 md:min-h-24")}
      style={{ gridTemplateRows: `repeat(${rows}, auto) 1fr` }}
    >
      {days.map((date, i) =>
        date ? (
          <button
            key={date}
            type="button"
            aria-pressed={day(date).selected}
            aria-label={day(date).label}
            onClick={day(date).onSelect}
            className={cellClass(day(date))}
            style={{ gridColumn: i + 1, gridRow: "1 / -1" }}
          />
        ) : (
          <div key={`pad-${i}`} aria-hidden style={{ gridColumn: i + 1, gridRow: "1 / -1" }} />
        ),
      )}
      {days.map(
        (date, i) =>
          date && (
            <span
              key={`n-${date}`}
              aria-hidden
              className={cn(
                "pointer-events-none px-1 pt-0.5 text-center font-mono text-xs tabular-nums md:px-1.5 md:pt-1 md:text-left",
                day(date).past && "text-muted-foreground",
                day(date).today && "font-semibold text-primary",
              )}
              style={{ gridColumn: i + 1, gridRow: 1 }}
            >
              {Number(date.slice(8))}
            </span>
          ),
      )}
      {segs
        .filter((s) => s.lane < lanes)
        .map((s) => (
          <Chip
            key={s.item.key}
            chip={s.item}
            wrap={false}
            startsHere={s.startsHere}
            endsHere={s.endsHere}
            style={{ gridColumn: `${s.col + 1} / span ${s.span}`, gridRow: s.lane + 2 }}
          />
        ))}
      {hidden.map(
        (n, i) =>
          n > 0 && (
            <span
              key={`more-${i}`}
              aria-hidden
              className="pointer-events-none z-10 px-1 font-sans text-[10px] font-normal leading-tight text-muted-foreground md:px-1.5 md:text-[11px]"
              style={{ gridColumn: i + 1, gridRow: used + 2 }}
            >
              +{n}
              <span className="hidden md:inline"> more</span>
            </span>
          ),
      )}
    </div>
  );
}

// DayRow is one day of a phone's week: its weekday and date beside every
// chip on it, whole.
function DayRow({ date, chips, ...d }: DayState & { date: string; chips: DayChip[] }) {
  return (
    <button
      type="button"
      aria-pressed={d.selected}
      aria-label={d.label}
      onClick={d.onSelect}
      className={cn(cellClass(d), "flex min-h-14 min-w-0 items-start gap-2 p-1.5 text-left")}
    >
      <span aria-hidden className="flex w-10 shrink-0 flex-col items-center text-xs leading-tight">
        <span className="text-[10px] uppercase tracking-[0.12em] text-muted-foreground">{formatDay(date, 0).slice(0, 3)}</span>
        <span>{Number(date.slice(8))}</span>
      </span>
      <span aria-hidden className="flex min-w-0 flex-1 flex-col gap-0.5">
        {chips.map((c) => (
          <Chip key={c.key} chip={c} wrap startsHere={c.start === date} endsHere={c.end === date} />
        ))}
      </span>
    </button>
  );
}

// Chip is one title: a bar across its days in a week row, cut to fit, or
// whole in a phone's week. Its rounded ends are its own first and last
// days; a chip that carries on past its row runs square to the edge.
function Chip({
  chip: c,
  wrap,
  startsHere,
  endsHere,
  style,
}: {
  chip: DayChip;
  wrap: boolean;
  startsHere: boolean;
  endsHere: boolean;
  style?: CSSProperties;
}) {
  const color = c.late ? "var(--destructive)" : c.color;
  return (
    <span
      className={cn(
        "pointer-events-none z-10 flex min-w-0 items-baseline gap-1 py-px pl-1 pr-0.5 font-sans text-[10px] font-normal leading-tight text-foreground md:py-0.5 md:pr-1 md:text-[11px]",
        !wrap && (startsHere ? "ml-0.5 rounded-l-sm md:ml-1 md:rounded-l" : "-ml-px"),
        !wrap && (endsHere ? "mr-0.5 rounded-r-sm md:mr-1 md:rounded-r" : "-mr-px"),
        wrap && "rounded-sm",
        c.late && "text-destructive",
        c.quiet && !c.late && "text-muted-foreground",
        c.struck && "line-through",
      )}
      style={{
        ...style,
        backgroundColor: `color-mix(in srgb, ${color} ${c.quiet ? 8 : 18}%, transparent)`,
        boxShadow: startsHere ? `inset 2px 0 0 ${color}` : undefined,
      }}
    >
      {c.time && startsHere && (
        <span className={cn("shrink-0 font-mono tabular-nums text-muted-foreground", !wrap && "hidden md:inline")}>
          {c.time}
        </span>
      )}
      <span className={wrap ? "min-w-0 [overflow-wrap:anywhere]" : "truncate max-md:text-clip"}>{c.title}</span>
    </span>
  );
}
