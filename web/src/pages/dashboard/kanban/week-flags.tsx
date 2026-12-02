import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { CalendarClock } from "lucide-react";

import { Button } from "@/components/ui/button";
import { kanbanErrorText } from "@/lib/kanban";
import { formatDue } from "@/lib/kanban-schedule";
import { weekLabel } from "@/lib/weeks";
import type { KanbanCard, KanbanColumn } from "@/types/kanban";
import { useKanbanQueue } from "./use-kanban-queue";

// DueStrip lists the Backlog's cards due in the week shown, each with a
// one-tap pull into it. Planning leaves the due as it is.
export function DueStrip({
  boardId,
  columns,
  cards,
  week,
  onChanged,
}: {
  boardId: string;
  columns: KanbanColumn[];
  cards: KanbanCard[];
  week: string;
  onChanged: () => void;
}) {
  const queue = useKanbanQueue(boardId, columns);
  const [error, setError] = useState("");
  const pull = useMutation({
    mutationFn: (card: KanbanCard) => queue.editCard(card, { week }),
    onMutate: () => setError(""),
    onError: (err) => setError(kanbanErrorText(err, "Couldn't plan this card")),
    onSettled: onChanged,
  });
  if (cards.length === 0) return null;
  const year = new Date().getFullYear();
  return (
    <section
      aria-labelledby="kanban-due-strip"
      className="mt-4 rounded-xl border border-dashed border-amber-500/50 bg-amber-500/5 p-3"
    >
      <h2 id="kanban-due-strip" className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.18em] text-amber-600 dark:text-amber-400">
        <CalendarClock className="h-3.5 w-3.5" aria-hidden />
        Due this week, not planned
      </h2>
      <ul className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map((card) => (
          <li key={card.id} className="flex items-center gap-2 rounded-lg border border-border bg-card py-1 pl-3 pr-1">
            <span className="min-w-0 flex-1">
              <span className="block break-words text-sm">{card.title}</span>
              {card.due && (
                <span className="block font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground tabular-nums">
                  Due {formatDue(card.due, year)}
                </span>
              )}
            </span>
            <Button
              variant="outline"
              className="min-h-11 shrink-0"
              disabled={pull.isPending && pull.variables?.id === card.id}
              aria-label={`Pull ${card.title} into ${weekLabel(week)}`}
              onClick={() => pull.mutate(card)}
            >
              Pull in
            </Button>
          </li>
        ))}
      </ul>
      {error && <p className="mt-2 text-sm text-destructive">{error}</p>}
    </section>
  );
}
