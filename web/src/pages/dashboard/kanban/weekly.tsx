import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, ClipboardCheck, Inbox, Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { kanbanErrorText } from "@/lib/kanban";
import { newCardColumn } from "@/lib/kanban-columns";
import { addWeeks, isPastWeek, weekLabel, weekRange } from "@/lib/weeks";
import type { KanbanCard, KanbanColumn } from "@/types/kanban";
import { useKanbanQueue } from "./use-kanban-queue";

// A weekly board's week switcher and Backlog (coreban ADR-0008): one week
// at a time under the board's own columns, the rest of its cards in the
// Backlog to plan from.

// WeekBar steps through a weekly board's weeks. week is the one shown,
// current the owner's this week.
export function WeekBar({
  week,
  current,
  backlogCount,
  onWeek,
  onBacklog,
  onReview,
}: {
  week: string;
  current: string | undefined;
  backlogCount: number | undefined;
  onWeek: (week: string) => void;
  onBacklog: () => void;
  onReview: () => void;
}) {
  const past = isPastWeek(week, current);
  return (
    <div className="mt-4 flex flex-wrap items-center gap-2">
      <nav aria-label="Weeks" className="flex items-center gap-1 rounded-lg border border-border p-0.5">
        <Button
          variant="ghost"
          size="icon"
          className="min-h-11 min-w-11"
          aria-label="Previous week"
          onClick={() => onWeek(addWeeks(week, -1))}
        >
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <p className="min-w-36 px-1 text-center leading-tight" aria-live="polite">
          <span className="block text-sm font-semibold tabular-nums">{weekLabel(week)}</span>
          <span className="block font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
            {week === current ? "This week" : weekRange(week)}
          </span>
        </p>
        <Button
          variant="ghost"
          size="icon"
          className="min-h-11 min-w-11"
          aria-label="Next week"
          onClick={() => onWeek(addWeeks(week, 1))}
        >
          <ChevronRight className="h-4 w-4" />
        </Button>
      </nav>
      {current !== undefined && week !== current && (
        <Button variant="ghost" className="min-h-11" onClick={() => onWeek(current)}>
          This week
        </Button>
      )}
      <Button variant="outline" className="min-h-11" onClick={onBacklog}>
        <Inbox className="h-4 w-4" aria-hidden />
        Backlog
        {backlogCount !== undefined && <span className="tabular-nums text-muted-foreground">{backlogCount}</span>}
      </Button>
      <Button variant="outline" className="min-h-11" onClick={onReview}>
        <ClipboardCheck className="h-4 w-4" aria-hidden />
        Review
      </Button>
      {past && (
        <p className="basis-full text-xs text-muted-foreground">
          A past week is a record: cards can't be planned into or out of it.
        </p>
      )}
    </div>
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
  const [title, setTitle] = useState("");
  const [error, setError] = useState("");
  const plan = useMutation({
    mutationFn: (card: KanbanCard) => queue.editCard(card, { week }),
    onMutate: () => setError(""),
    onSuccess: onChanged,
    onError: (err) => setError(kanbanErrorText(err, "Couldn't plan this card")),
  });
  const add = useMutation({
    mutationFn: (t: string) => queue.createCard(newCardColumn(columns), t, undefined, null),
    onMutate: () => setError(""),
    onSuccess: () => {
      setTitle("");
      onChanged();
    },
    onError: (err) => setError(kanbanErrorText(err, "Couldn't add this card")),
  });

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Backlog</DialogTitle>
          <DialogDescription>
            Cards planned into no week. Plan one into {weekLabel(week)} to work on it then.
          </DialogDescription>
        </DialogHeader>
        <form
          className="flex items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const t = title.trim();
            if (t && !add.isPending) add.mutate(t);
          }}
        >
          <div className="grid flex-1 gap-2">
            <Label htmlFor="kanban-backlog-new">New backlog card</Label>
            <Input
              id="kanban-backlog-new"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="min-h-11"
            />
          </div>
          <Button type="submit" className="min-h-11" disabled={add.isPending || !title.trim()}>
            <Plus className="h-4 w-4" aria-hidden />
            Add
          </Button>
        </form>
        {error && <p className="text-sm text-destructive">{error}</p>}
        {cards === undefined ? (
          <div className="h-24 animate-pulse rounded-lg bg-muted" aria-busy="true" />
        ) : cards.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing in the Backlog.</p>
        ) : (
          <ul aria-label="Backlog cards" className="grid gap-2">
            {cards.map((card) => (
              <li
                key={card.id}
                className="flex items-center gap-3 rounded-lg border border-border bg-card py-1 pl-3 pr-1"
              >
                <button
                  type="button"
                  className="min-h-11 min-w-0 flex-1 break-words text-left text-sm hover:underline"
                  onClick={() => onOpenCard(card.id)}
                >
                  {card.title}
                </button>
                <Button
                  variant="outline"
                  className="min-h-11 shrink-0"
                  disabled={plan.isPending}
                  aria-label={`Plan ${card.title} into ${weekLabel(week)}`}
                  onClick={() => plan.mutate(card)}
                >
                  Plan into {weekLabel(week)}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}
