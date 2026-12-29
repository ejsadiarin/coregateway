import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type TouchEvent } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import { hiddenPerDay, layoutWeek, type Span } from "@/lib/calendar-lanes";
import { formatDay } from "@/lib/kanban-schedule";
import { fromEdge, swipeAxis, swipeTo } from "@/lib/page-swipe";
import { cn } from "@/lib/utils";
import { inWeekOrder, useWeekStart } from "@/lib/week-start";
import type { CalendarNav } from "./use-calendar-nav";

// The parts the Kanban calendars share (coregateway#151): a month or a
// week of day cells that show what's on each day by title, as Google
// Calendar does, so a schedule can be skimmed without opening each day.

const weekdayHeads = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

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
// is instead a list of its days, every title in full.
//
// On a touch screen the page follows a sideways drag, the month or week
// before or after it showing beside it, and lands on whichever the finger
// lets go towards (coregateway#154). The arrows and Today slide a new page
// in from its side.
export function CalendarGrid({
  nav,
  today,
  year,
  loading,
  chips,
  describe,
  onDropCard,
}: {
  nav: CalendarNav;
  today: string;
  year: number;
  loading?: boolean;
  chips: DayChip[];
  // describe is what a day's button says to a screen reader beyond its date.
  describe: (date: string) => string;
  // A card dragged in from the side (its id as text/card) dropped on a day.
  onDropCard?: (date: string, cardId: string) => void;
}) {
  const week = nav.mode === "week";
  const weekStart = useWeekStart();
  const track = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  // What a landing or spring-back does once it's over, and its timer.
  const pending = useRef<{ timer: number; done: () => void } | null>(null);
  // The pages either side, shown while a drag or its landing is under way.
  const [peek, setPeek] = useState(false);
  // The page on show and which way it came: 1 from later, -1 from earlier,
  // 0 for the first one, a switch between month and week, or one a swipe
  // already brought into place.
  const [page, setPage] = useState({ first: nav.first, mode: nav.mode, dir: 0 });
  const [swiped, setSwiped] = useState(false);
  if (page.first !== nav.first || page.mode !== nav.mode) {
    setPage({
      first: nav.first,
      mode: nav.mode,
      dir: swiped || page.mode !== nav.mode ? 0 : nav.first > page.first ? 1 : -1,
    });
    setSwiped(false);
  }

  // moveTo puts the track x pixels off centre, gliding there or not.
  const moveTo = (x: number, glide: boolean) => {
    const el = track.current;
    if (!el) return;
    el.style.transition = glide ? `transform ${landMs}ms cubic-bezier(0.22, 1, 0.36, 1)` : "none";
    el.style.transform = x ? `translateX(${x}px)` : "";
  };
  // A new page lands centred, before it paints, with its sides put away.
  useLayoutEffect(() => {
    moveTo(0, false);
    setPeek(false);
  }, [nav.first, nav.mode]);
  useEffect(() => () => window.clearTimeout(pending.current?.timer), []);
  // after runs done once the glide has had time to finish; finish runs it
  // straight away, as when a finger comes down again before then.
  const after = (ms: number, done: () => void) => {
    pending.current = { timer: window.setTimeout(finish, ms), done };
  };
  const finish = () => {
    const p = pending.current;
    if (!p) return;
    pending.current = null;
    window.clearTimeout(p.timer);
    p.done();
  };

  const onTouchStart = (e: TouchEvent<HTMLDivElement>) => {
    finish();
    const t = e.touches[0];
    if (e.touches.length !== 1 || fromEdge(t.clientX, window.innerWidth)) {
      drag.current = null;
      return;
    }
    const now = e.timeStamp;
    drag.current = { x: t.clientX, y: t.clientY, axis: null, dx: 0, at: now, lastX: t.clientX, velocity: 0 };
  };
  const onTouchMove = (e: TouchEvent<HTMLDivElement>) => {
    const d = drag.current;
    const t = e.touches[0];
    if (!d || !t) return;
    const dx = t.clientX - d.x;
    if (d.axis === null) {
      d.axis = swipeAxis(dx, t.clientY - d.y);
      if (d.axis === "y") drag.current = null;
      if (d.axis !== "x") return;
      setPeek(true);
    }
    const dt = e.timeStamp - d.at;
    if (dt > 0) d.velocity = 0.8 * ((t.clientX - d.lastX) / dt) + 0.2 * d.velocity;
    d.at = e.timeStamp;
    d.lastX = t.clientX;
    d.dx = dx;
    moveTo(dx, false);
  };
  const onTouchEnd = () => {
    const d = drag.current;
    drag.current = null;
    if (!d || d.axis !== "x") return;
    const width = track.current?.offsetWidth ?? window.innerWidth;
    const go = swipeTo(d.dx, width, d.velocity);
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (go === 0) {
      moveTo(0, !reduced);
      after(reduced ? 0 : landMs, () => setPeek(false));
      return;
    }
    const land = () => {
      setSwiped(true);
      if (go === 1) nav.next();
      else nav.prev();
    };
    if (reduced) return land();
    moveTo(-go * (width + pageGap), true);
    after(landMs, land);
  };

  // month: the page's own (null for a week); a day of another is dimmed.
  const day = (month: string | null) => (date: string) => ({
    outside: month !== null && !date.startsWith(month),
    today: date === today,
    past: date < today,
    selected: date === nav.selected,
    label: `${formatDay(date, year)}${describe(date)}`,
    onSelect: () => nav.pick(date),
    onDrop: onDropCard && ((id: string) => onDropCard(date, id)),
  });
  const pageProps = { week, chips };
  return (
    <div
      className={cn("mt-2 touch-pan-y overflow-clip [overflow-clip-margin:4px]", loading && "animate-pulse")}
      role="group"
      aria-label={`Days of ${nav.title}`}
      aria-busy={loading}
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
      onTouchCancel={onTouchEnd}
    >
      <div className={cn("grid grid-cols-7 gap-0.5 md:gap-1", week && "hidden md:grid")}>
        {inWeekOrder(weekdayHeads, weekStart).map((d) => (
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
      <div ref={track} className="relative">
        <div
          // A new key for each page plays its slide in from the side it came.
          key={nav.first}
          className={cn(
            page.dir !== 0 && "duration-200 animate-in fade-in-0 motion-reduce:animate-none",
            page.dir === 1 && "slide-in-from-right-8",
            page.dir === -1 && "slide-in-from-left-8",
          )}
        >
          <Page grid={nav.grid} day={day(nav.month)} {...pageProps} />
        </div>
        {peek &&
          ([-1, 1] as const).map((dir) => (
            <div
              key={dir}
              aria-hidden
              inert
              className="absolute top-0 w-full"
              style={{ left: `calc(${dir * 100}% + ${dir * pageGap}px)` }}
            >
              <Page grid={nav.gridAt(dir)} day={day(nav.monthAt(dir))} {...pageProps} />
            </div>
          ))}
      </div>
    </div>
  );
}

// A drag under way: where it went down, which way it reads (null until it
// can tell), how far it has come, and how fast it was going (px/ms).
type Drag = { x: number; y: number; axis: "x" | "y" | null; dx: number; at: number; lastX: number; velocity: number };

// How long a page takes to land, and the space between pages as they slide.
const landMs = 280;
const pageGap = 16;

// Page is one month or week: its week rows, or a phone's list of days.
function Page({
  grid,
  week,
  chips,
  day,
}: {
  grid: string[];
  week: boolean;
  chips: DayChip[];
  day: (date: string) => DayState;
}) {
  const rows: string[][] = [];
  for (let i = 0; i < grid.length; i += 7) rows.push(grid.slice(i, i + 7));
  return (
    <>
      <div className={cn("flex flex-col gap-0.5 md:gap-1", week && "hidden md:flex")}>
        {rows.map((row) => (
          <WeekRow key={row[0]} days={row} chips={chips} lanes={week ? Infinity : monthLanes} tall={week} day={day} />
        ))}
      </div>
      {week && (
        <div className="flex flex-col gap-0.5 md:hidden">
          {grid.map((date) => (
            <DayRow key={date} date={date} chips={chips.filter((c) => covers(c, date))} {...day(date)} />
          ))}
        </div>
      )}
    </>
  );
}

type DayState = {
  // A day of the month before or after, filling the first or last week.
  outside: boolean;
  today: boolean;
  past: boolean;
  selected: boolean;
  label: string;
  onSelect: () => void;
  onDrop?: (cardId: string) => void;
};

// dropProps make a day cell take a card dragged from the tray.
const dropProps = (d: DayState) =>
  d.onDrop
    ? {
        onDragOver: (e: React.DragEvent) => {
          if (!e.dataTransfer.types.includes("text/card")) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = "move";
          e.currentTarget.setAttribute("data-over", "");
        },
        onDragLeave: (e: React.DragEvent) => e.currentTarget.removeAttribute("data-over"),
        onDrop: (e: React.DragEvent) => {
          e.currentTarget.removeAttribute("data-over");
          const id = e.dataTransfer.getData("text/card");
          if (id) {
            e.preventDefault();
            d.onDrop!(id);
          }
        },
      }
    : {};

const cellClass = (d: DayState) =>
  cn(
    "rounded-md border border-border/60 font-mono text-sm tabular-nums transition-colors hover:bg-muted md:rounded-lg",
    d.past && "text-muted-foreground",
    d.outside && "border-border/25",
    d.selected && "bg-muted/60 ring-1 ring-foreground/25 hover:bg-muted",
    "data-[over]:bg-primary/15 data-[over]:ring-2 data-[over]:ring-primary",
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
  days: string[];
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
      {days.map((date, i) => (
        <button
          key={date}
          type="button"
          aria-pressed={day(date).selected}
          aria-label={day(date).label}
          onClick={day(date).onSelect}
          {...dropProps(day(date))}
          className={cellClass(day(date))}
          style={{ gridColumn: i + 1, gridRow: "1 / -1" }}
        />
      ))}
      {days.map((date, i) => (
        <span
          key={`n-${date}`}
          aria-hidden
          className={cn(
            "pointer-events-none px-1 pt-0.5 text-center font-mono text-xs tabular-nums md:px-1.5 md:pt-1 md:text-left",
            day(date).past && "text-muted-foreground",
            day(date).outside && "text-muted-foreground opacity-60",
          )}
          style={{ gridColumn: i + 1, gridRow: 1 }}
        >
          {/* Today is a filled disc, as in any calendar: found at a glance.
              The 1st of the month beside it names that month. */}
          <span
            className={cn(
              "inline-grid h-5 min-w-5 place-items-center whitespace-nowrap rounded-full px-1",
              day(date).today && "bg-primary font-semibold text-primary-foreground",
            )}
          >
            {day(date).outside && date.endsWith("-01") ? formatDay(date, Number(date.slice(0, 4))).slice(4) : Number(date.slice(8))}
          </span>
        </span>
      ))}
      {segs
        .filter((s) => s.lane < lanes)
        .map((s) => (
          <Chip
            key={s.item.key}
            chip={s.item}
            // Dimmed when every day it covers here is another month's.
            dim={days.slice(s.col, s.col + s.span).every((d) => day(d).outside)}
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
        <span
          className={cn(
            "mt-0.5 inline-grid h-6 min-w-6 place-items-center rounded-full px-1 font-mono tabular-nums",
            d.today && "bg-primary font-semibold text-primary-foreground",
          )}
        >
          {Number(date.slice(8))}
        </span>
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
  dim = false,
  wrap,
  startsHere,
  endsHere,
  style,
}: {
  chip: DayChip;
  dim?: boolean;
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
        dim && "opacity-50",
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
