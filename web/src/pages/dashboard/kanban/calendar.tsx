import { useState } from "react";
import { Link } from "react-router-dom";
import { useQueries, useQuery } from "@tanstack/react-query";
import { CalendarRange, ChevronLeft, ChevronRight, Clock } from "lucide-react";

import { usePageTitle } from "@/components/layout/page-title";
import { Button } from "@/components/ui/button";
import { useUserTimezone } from "@/hooks/use-user-timezone";
import { byDueDay, dueCards, isLate, type DueCard } from "@/lib/due-calendar";
import { clockLabel } from "@/lib/format";
import { fetchKanbanBoards, fetchKanbanCards, kanbanErrorText } from "@/lib/kanban";
import { formatDay, wallNowIn } from "@/lib/kanban-schedule";
import { monthGrid, shiftMonth } from "@/lib/reminder-calendar";
import { cn } from "@/lib/utils";
import { labelColor } from "./board-logic";
import { BoardMark, LabelPill, StatusIcon } from "./kanban-ui";

// Calendar: every board's unarchived cards on the day they're due, a month
// at a time (coregateway#149). Cards are changed on their board; this page
// only tracks when they're due.

const monthNames = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const weekdayHeads = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const monthTitle = (month: string) => `${monthNames[Number(month.slice(5)) - 1]} ${month.slice(0, 4)}`;
// How many titles a wide day cell shows before "+N more".
const cellTitles = 3;

const cardLink = (c: DueCard) => `/dashboard/kanban/${c.board.id}?card=${encodeURIComponent(c.card.id)}`;

export default function KanbanCalendarPage() {
  usePageTitle("Calendar");
  const boardsQuery = useQuery({ queryKey: ["kanban", "boards"], queryFn: fetchKanbanBoards });
  // Only boards coreban has: one still in the Outbox has no cards to list.
  const boards = (boardsQuery.data ?? []).filter((b) => b.created_at);
  const cardQueries = useQueries({
    queries: boards.map((b) => ({
      queryKey: ["kanban", "board", b.id, "cards"],
      queryFn: () => fetchKanbanCards(b.id),
    })),
  });
  const all = dueCards(cardQueries.map((q, i) => ({ board: boards[i], cards: q.data ?? [] })));
  const loading = boardsQuery.isLoading || cardQueries.some((q) => q.isLoading);
  const failed = boardsQuery.error ?? cardQueries.find((q) => q.error)?.error;

  return (
    <div className="pb-6">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-border px-4 py-2 md:px-6">
        <div className="flex min-w-0 items-center gap-2.5">
          <CalendarRange className="h-5 w-5 text-muted-foreground" aria-hidden />
          <h1 className="text-base font-semibold tracking-tight md:text-lg">Calendar</h1>
        </div>
        <p className="basis-full text-xs text-muted-foreground">
          Every board's cards on the day they're due. Open a card to change it on its board.
        </p>
      </div>

      {failed && (
        <div className="mt-4 px-4 md:px-6">
          <p className="text-sm text-destructive">{kanbanErrorText(failed, "Couldn't load every board's cards")}</p>
          <Button
            variant="outline"
            className="mt-2 min-h-11"
            onClick={() => {
              void boardsQuery.refetch();
              cardQueries.forEach((q) => q.error && void q.refetch());
            }}
          >
            Retry
          </Button>
        </div>
      )}

      <DueCalendar className="mt-4 px-4 md:px-6" cards={all} loading={loading} showBoard />
    </div>
  );
}

// DueCalendar is a month of due cards: a grid with each day's cards, and
// the chosen day's listed below it. A card opens through onOpen, or else
// on its board; showBoard names each card's board.
export function DueCalendar({
  cards: all,
  loading,
  showBoard,
  onOpen,
  className,
}: {
  cards: DueCard[];
  loading?: boolean;
  showBoard?: boolean;
  onOpen?: (c: DueCard) => void;
  className?: string;
}) {
  const timezone = useUserTimezone().data?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  const wallNow = wallNowIn(new Date(), timezone);
  const today = wallNow.slice(0, 10);
  const year = Number(today.slice(0, 4));
  const days = byDueDay(all);

  const [month, setMonth] = useState(today.slice(0, 7));
  const [selected, setSelected] = useState(today);
  const goTo = (m: string) => {
    setMonth(m);
    setSelected(m === today.slice(0, 7) ? today : `${m}-01`);
  };

  const inMonth = all.filter((c) => c.day.startsWith(month));
  const late = all.filter((c) => isLate(c, wallNow));
  const chosen = days.get(selected) ?? [];

  return (
    <div className={className}>
      <div className="flex flex-wrap items-center gap-1">
        <h2 className="text-base font-semibold tracking-tight" aria-live="polite">
          {monthTitle(month)}
        </h2>
        {!loading && (
          <span className="ml-2 flex flex-1 items-center gap-2 text-xs tabular-nums text-muted-foreground">
            <span>{inMonth.length} due</span>
            {late.length > 0 && (
              <>
                <span aria-hidden className="h-3 w-px bg-border" />
                <button
                  type="button"
                  className="min-h-11 text-destructive hover:underline md:min-h-0"
                  onClick={() => {
                    const first = late.reduce((a, b) => (b.day < a.day ? b : a));
                    setMonth(first.day.slice(0, 7));
                    setSelected(first.day);
                  }}
                >
                  {late.length} overdue
                </button>
              </>
            )}
          </span>
        )}
        <span className="ml-auto flex items-center gap-1">
          <Button variant="ghost" className="min-h-11" disabled={selected === today} onClick={() => goTo(today.slice(0, 7))}>
            Today
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="min-h-11 min-w-11"
            aria-label="Previous month"
            onClick={() => goTo(shiftMonth(month, -1))}
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="min-h-11 min-w-11"
            aria-label="Next month"
            onClick={() => goTo(shiftMonth(month, 1))}
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </span>
      </div>

      <div
        className={cn("mt-2 grid grid-cols-7 gap-1", loading && "animate-pulse")}
        role="group"
        aria-label={`Days of ${monthTitle(month)}`}
        aria-busy={loading}
      >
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
        {monthGrid(month).map((date, i) =>
          date ? (
            <DayCell
              key={date}
              date={date}
              cards={days.get(date) ?? []}
              wallNow={wallNow}
              today={date === today}
              past={date < today}
              selected={date === selected}
              label={formatDay(date, year)}
              onSelect={() => setSelected(date)}
            />
          ) : (
            <div key={`pad-${i}`} aria-hidden />
          ),
        )}
      </div>

      <section aria-labelledby="calendar-day" className="mt-6">
        <h2 id="calendar-day" className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
          {formatDay(selected, year)}
          {selected === today && " · Today"}
        </h2>
        {chosen.length === 0 ? (
          <p className="mt-2 border-y border-border py-6 text-sm text-muted-foreground">Nothing due this day.</p>
        ) : (
          <ul className="mt-2 divide-y divide-border border-y border-border" aria-label={`Due ${formatDay(selected, year)}`}>
            {chosen.map((c) => (
              <li key={c.card.id}>
                <DueRow due={c} late={isLate(c, wallNow)} showBoard={showBoard} onOpen={onOpen} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

// DayCell is one day of the month: on a phone its date and a dot per due
// card, wider its date and the first few titles.
function DayCell({
  date,
  cards,
  wallNow,
  today,
  past,
  selected,
  label,
  onSelect,
}: {
  date: string;
  cards: DueCard[];
  wallNow: string;
  today: boolean;
  past: boolean;
  selected: boolean;
  label: string;
  onSelect: () => void;
}) {
  const count = cards.length;
  const anyLate = cards.some((c) => isLate(c, wallNow));
  return (
    <button
      type="button"
      aria-pressed={selected}
      aria-label={`${label}${count ? `, ${count} due` : ""}${anyLate ? ", overdue" : ""}`}
      onClick={onSelect}
      className={cn(
        "flex min-h-11 min-w-0 flex-col items-center gap-1 rounded-lg border border-transparent py-1 text-left font-mono text-sm tabular-nums transition-colors hover:bg-muted md:min-h-24 md:items-stretch md:border-border md:p-1.5",
        past && "text-muted-foreground",
        today && "font-semibold text-primary md:border-primary/50",
        selected && "bg-primary/10 ring-2 ring-primary hover:bg-primary/15",
      )}
    >
      <span aria-hidden className="md:text-xs">
        {Number(date.slice(8))}
      </span>
      {/* A phone has room for dots only. */}
      <span aria-hidden className="flex h-1.5 items-center gap-0.5 md:hidden">
        {cards.slice(0, 3).map((c) => (
          <span
            key={c.card.id}
            className={cn(
              "h-1.5 w-1.5 rounded-full",
              isLate(c, wallNow) ? "bg-destructive" : c.card.status === "done" ? "bg-muted-foreground/60" : "bg-primary",
            )}
          />
        ))}
      </span>
      <span aria-hidden className="hidden min-w-0 flex-col gap-0.5 md:flex">
        {cards.slice(0, cellTitles).map((c) => (
          <span
            key={c.card.id}
            className={cn(
              "flex min-w-0 items-center gap-1 rounded px-1 py-0.5 font-sans text-[11px] font-normal leading-tight text-foreground",
              isLate(c, wallNow) ? "bg-destructive/10 text-destructive" : "bg-muted",
              c.card.status === "done" && "text-muted-foreground line-through",
            )}
          >
            <span
              className="h-1.5 w-1.5 shrink-0 rounded-full"
              style={{ backgroundColor: c.card.labels[0] ? labelColor(c.card.labels[0]) : "var(--muted-foreground)" }}
            />
            <span className="truncate">{c.card.title}</span>
          </span>
        ))}
        {count > cellTitles && (
          <span className="px-1 font-sans text-[11px] font-normal text-muted-foreground">+{count - cellTitles} more</span>
        )}
      </span>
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
    "flex min-h-11 w-full items-start gap-3 px-1 py-2.5 text-left transition-colors hover:bg-muted/60 focus-visible:bg-muted/60";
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
    <Link to={cardLink(due)} className={rowClass}>
      {body}
    </Link>
  );
}
