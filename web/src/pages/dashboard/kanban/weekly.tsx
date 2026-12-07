import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CalendarPlus, ChevronLeft, ChevronRight, ClipboardCheck, Clock3, Inbox, Plus, Undo2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { feedKey } from "@/lib/feed";
import { kanbanErrorText } from "@/lib/kanban";
import { newCardColumn } from "@/lib/kanban-columns";
import { cn } from "@/lib/utils";
import { addWeeks, isPastWeek, isoWeek, weekLabel, weekRange } from "@/lib/weeks";
import type { KanbanCard, KanbanColumn } from "@/types/kanban";
import { progressText } from "./board-logic";
import { LabelPill, ProgressBar, StatusIcon } from "./kanban-ui";
import { useKanbanQueue } from "./use-kanban-queue";

// A weekly board's week switcher and Backlog (coreban ADR-0008): one week
// at a time under the board's own columns, the rest of its cards in the
// Backlog to plan from.

// WeekBar steps through a weekly board's weeks, as a cycle's header: the
// week shown, how far along it is, how long it has left, and the way to its
// Backlog and Week review. week is the one shown, current the owner's this
// week.
export function WeekBar({
  week,
  current,
  status,
  progress,
  backlogCount,
  onWeek,
  onBacklog,
  onReview,
}: {
  week: string;
  current: string | undefined;
  // Where the week stands against today: "4 days left", "Ended".
  status: string;
  progress: { done: number; inProgress: number; total: number };
  backlogCount: number | undefined;
  onWeek: (week: string) => void;
  onBacklog: () => void;
  onReview: () => void;
}) {
  const past = isPastWeek(week, current);
  const pct = progress.total === 0 ? 0 : Math.round((progress.done / progress.total) * 100);
  const iconButton =
    "relative h-11 w-10 px-0 text-muted-foreground hover:text-foreground md:h-9 md:w-auto md:gap-1.5 md:px-2.5 md:text-xs [&_svg]:size-5 [&_svg]:shrink-0 md:[&_svg]:size-4";
  return (
    <div className="grid gap-1.5 border-b border-border px-2 pb-2.5 pt-1.5 md:px-4">
      <div className="flex items-center gap-1">
        <nav aria-label="Weeks" className="flex min-w-0 items-center gap-0.5">
          <Button
            variant="ghost"
            size="icon"
            className="h-11 w-9 shrink-0 sm:w-11 md:h-8 md:w-8"
            aria-label="Previous week"
            onClick={() => onWeek(addWeeks(week, -1))}
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <WeekTitle week={week} />
          <Button
            variant="ghost"
            size="icon"
            className="h-11 w-9 shrink-0 sm:w-11 md:h-8 md:w-8"
            aria-label="Next week"
            onClick={() => onWeek(addWeeks(week, 1))}
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
          {week === current && <NowPill />}
        </nav>
        {current !== undefined && week !== current && (
          <Button
            variant="ghost"
            className="h-11 gap-1.5 px-2 text-xs text-primary hover:text-primary md:h-8"
            onClick={() => onWeek(current)}
          >
            <Undo2 className="h-3.5 w-3.5" aria-hidden />
            This week
          </Button>
        )}
        <div className="ml-auto flex shrink-0 items-center">
          <Button
            variant="ghost"
            className={iconButton}
            aria-label={backlogCount === undefined ? "Backlog" : `Backlog, ${backlogCount} ${backlogCount === 1 ? "card" : "cards"}`}
            title="Backlog"
            onClick={onBacklog}
          >
            <Inbox aria-hidden />
            <span className="hidden md:inline">Backlog</span>
            {!!backlogCount && (
              <span
                aria-hidden
                className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-muted px-1 font-mono text-[9px] tabular-nums text-foreground md:static md:h-auto md:min-w-0 md:bg-transparent md:px-0 md:text-xs md:text-muted-foreground"
              >
                {backlogCount}
              </span>
            )}
          </Button>
          <Button variant="ghost" className={iconButton} aria-label="Review" title="Week review" onClick={onReview}>
            <ClipboardCheck aria-hidden />
            <span className="hidden md:inline">Review</span>
          </Button>
        </div>
      </div>
      {/* How far along the week is: a bar split into done and doing, then
          the count and the time left as one quiet line. */}
      <div className="flex items-center gap-3 px-2.5 md:px-2">
        <ProgressBar
          done={progress.done}
          inProgress={progress.inProgress}
          total={progress.total}
          className="h-1.5 flex-1"
        />
        <p className="flex shrink-0 items-center gap-2 font-mono text-[11px] tabular-nums text-muted-foreground">
          <span title={progressText(progress.done, progress.total)}>
            <span className="text-foreground">{progress.done}</span>/{progress.total}
            <span className="hidden sm:inline"> done</span> · {pct}%
          </span>
          <span aria-hidden className="h-3 w-px bg-border" />
          <span className="flex items-center gap-1">
            <Clock3 className="h-3 w-3" aria-hidden />
            {status}
          </span>
        </p>
      </div>
      {past && (
        <p className="px-2.5 text-xs text-muted-foreground md:px-2">
          A past week is a record: cards can't be planned into or out of it.
        </p>
      )}
    </div>
  );
}

// WeekTitle names the week shown by its days, with where it falls in its
// year: the ISO week number, a track filled that far through the year, and
// the year. Stepping weeks slides the new one in from the side it came from.
function WeekTitle({ week }: { week: string }) {
  const [shown, setShown] = useState({ week, from: "right" as "left" | "right" });
  if (shown.week !== week) setShown({ week, from: week > shown.week ? "right" : "left" });
  const iso = isoWeek(week);
  return (
    <p className="w-32 overflow-hidden text-center leading-tight sm:w-40 sm:px-1" aria-live="polite">
      <span
        key={week}
        className={cn(
          "block motion-safe:duration-300 motion-safe:animate-in motion-safe:fade-in-0",
          shown.from === "right" ? "motion-safe:slide-in-from-right-3" : "motion-safe:slide-in-from-left-3",
        )}
      >
        <span className="block whitespace-nowrap text-[13px] font-semibold tabular-nums">{weekRange(week)}</span>
        <span className="sr-only">
          , week {iso.week} of {iso.weeks}, {iso.year}
        </span>
        <span
          aria-hidden
          className="mt-1 flex items-center justify-center gap-1.5 font-mono text-[10px] tabular-nums text-muted-foreground"
          title={`Week ${iso.week} of ${iso.weeks}, ${iso.year}`}
        >
          W{iso.week}
          <span className="relative h-1 w-8 overflow-hidden rounded-full bg-muted sm:w-12">
            <span
              className="absolute inset-y-0 left-0 rounded-full bg-primary/80"
              style={{ width: `${(iso.week / iso.weeks) * 100}%` }}
            />
          </span>
          {iso.year}
        </span>
      </span>
    </p>
  );
}

// NowPill marks the week shown as this week. It pops in once; it doesn't
// loop (DESIGN §7 keeps perpetual motion to live dots).
function NowPill() {
  return (
    <span
      title="This week"
      className="ml-0.5 inline-flex h-6 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-primary/30 bg-primary/10 px-2 text-[11px] font-medium text-primary motion-safe:animate-in motion-safe:fade-in-0 motion-safe:zoom-in-95"
    >
      <span className="h-1.5 w-1.5 rounded-full bg-primary" aria-hidden />
      {/* Only the narrowest phones get the dot alone. */}
      <span className="sr-only min-[380px]:not-sr-only">This week</span>
    </span>
  );
}

// BacklogDialog lists a weekly board's Backlog: plan a card into week (the
// week shown, or this week while a past one is), or add one to it.
export function BacklogDialog({
  boardId,
  columns,
  cards,
  week,
  open,
  onClose,
  onOpenCard,
  onChanged,
}: {
  boardId: string;
  columns: KanbanColumn[];
  cards: KanbanCard[] | undefined;
  week: string;
  open: boolean;
  onClose: () => void;
  onOpenCard: (id: string) => void;
  onChanged: () => void;
}) {
  const queue = useKanbanQueue(boardId, columns);
  const queryClient = useQueryClient();
  const [title, setTitle] = useState("");
  const [error, setError] = useState("");
  const plan = useMutation({
    mutationFn: (card: KanbanCard) => queue.editCard(card, { week }),
    onMutate: () => setError(""),
    onSuccess: onChanged,
    onError: (err) => setError(kanbanErrorText(err, "Couldn't plan this card")),
  });
  const add = useMutation({
    // Its note goes in the Feed, as any card made on a board's page.
    mutationFn: (t: string) => queue.createCard(newCardColumn(columns), t, "new", null),
    onMutate: () => setError(""),
    onSuccess: () => {
      setTitle("");
      onChanged();
      void queryClient.invalidateQueries({ queryKey: feedKey });
    },
    onError: (err) => setError(kanbanErrorText(err, "Couldn't add this card")),
  });

  return (
    <Sheet open={open} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 sm:max-w-lg">
        <div className="border-b border-border px-5 pb-4 pr-12 pt-5">
          <SheetTitle className="flex items-center gap-2 text-base font-semibold">
            <Inbox className="h-4 w-4 text-muted-foreground" aria-hidden />
            Backlog
            {cards && <span className="font-mono text-xs tabular-nums text-muted-foreground">{cards.length}</span>}
          </SheetTitle>
          <SheetDescription className="mt-1 text-xs text-muted-foreground">
            Cards planned into no week. Plan one into {weekLabel(week)} to work on it then.
          </SheetDescription>
          <form
            className="mt-4 flex items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const t = title.trim();
              if (t && !add.isPending) add.mutate(t);
            }}
          >
            <div className="grid flex-1 gap-1.5">
              <Label htmlFor="kanban-backlog-new" className="sr-only">
                New backlog card
              </Label>
              <Input
                id="kanban-backlog-new"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Add a card to the Backlog"
                className="min-h-11 md:min-h-9"
              />
            </div>
            <Button type="submit" className="min-h-11 md:min-h-9" disabled={add.isPending || !title.trim()}>
              <Plus className="h-4 w-4" aria-hidden />
              Add
            </Button>
          </form>
          {error && <p className="mt-2 text-sm text-destructive">{error}</p>}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {cards === undefined ? (
            <div className="m-5 h-24 animate-pulse rounded-lg bg-muted" aria-busy="true" />
          ) : cards.length === 0 ? (
            <div className="flex flex-col items-start gap-2 px-5 py-8">
              <Inbox className="h-5 w-5 text-muted-foreground" aria-hidden />
              <p className="text-sm text-muted-foreground">Nothing in the Backlog.</p>
            </div>
          ) : (
            <ul aria-label="Backlog cards">
              {cards.map((card) => (
                <li key={card.id} className="group flex items-center gap-2 border-b border-border py-1 pl-5 pr-2">
                  <StatusIcon status={card.status} />
                  <button
                    type="button"
                    className="min-h-11 min-w-0 flex-1 truncate text-left text-[13px] font-medium hover:underline md:min-h-9"
                    onClick={() => onOpenCard(card.id)}
                  >
                    {card.title}
                  </button>
                  <span className="hidden gap-1 sm:flex" aria-hidden>
                    {card.labels.slice(0, 2).map((l) => (
                      <LabelPill key={l.id} label={l} />
                    ))}
                  </span>
                  <Button
                    variant="outline"
                    className="h-11 shrink-0 text-xs md:h-8"
                    disabled={plan.isPending}
                    aria-label={`Plan ${card.title} into ${weekLabel(week)}`}
                    onClick={() => plan.mutate(card)}
                  >
                    <CalendarPlus className="h-3.5 w-3.5" aria-hidden />
                    {weekLabel(week)}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
