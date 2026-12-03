import type { ReactNode } from "react";

import { statusLabel } from "@/lib/kanban-columns";
import { cn } from "@/lib/utils";
import { carriedOver } from "@/lib/weeks";
import type { KanbanCard, KanbanColumn } from "@/types/kanban";
import { cardLabel, keyboardMove, timeAgo, type DueLabel, type Move } from "./board-logic";
import { CardChips, ColumnHeading, LabelPill, StatusIcon } from "./kanban-ui";

// BoardList is a board's List view: each column a group of dense rows, in
// board order. Rows open the card; Alt + arrow keys move it as on the board
// (left and right to the previous or next group).
export function BoardList({
  columns,
  loading,
  dueLabel,
  onOpenCard,
  onMove,
  onAddCard,
  menu,
  columnHeading = "h2",
  className,
}: {
  columns: KanbanColumn[];
  loading?: boolean;
  dueLabel: (card: KanbanCard) => DueLabel | null;
  onOpenCard: (id: string) => void;
  onMove: (move: Move) => void;
  // Absent while nothing can be added (a past week).
  onAddCard?: (columnId: string) => void;
  menu?: (column: KanbanColumn, index: number) => ReactNode;
  columnHeading?: "h2" | "h3";
  className?: string;
}) {
  const now = new Date();
  return (
    <div className={cn("min-h-0 flex-1 overflow-y-auto border-t border-border pb-6", className)}>
      {loading &&
        [0, 1, 2].map((i) => (
          <div key={i} className="border-b border-border px-4 py-3 md:px-6" aria-busy="true">
            <div className="h-4 w-56 animate-pulse rounded bg-muted" />
          </div>
        ))}
      {columns.map((column, i) => {
        const cards = column.cards ?? [];
        return (
          <section key={column.id} aria-label={`${column.name} (${statusLabel[column.status]})`}>
            {/* Opaque, not blurred: blur is for fixed chrome only (DESIGN.md). */}
            <header className="sticky top-0 z-10 flex h-11 items-center gap-2 border-b border-border bg-[color-mix(in_srgb,var(--muted)_45%,var(--background))] pl-4 pr-2 md:h-9 md:pl-6 md:pr-4">
              <ColumnHeading
                column={column}
                count={cards.length}
                heading={columnHeading}
                onAddCard={onAddCard && (() => onAddCard(column.id))}
                menu={menu?.(column, i)}
              />
            </header>
            {cards.length === 0 ? (
              <p className="border-b border-border px-4 py-3 text-xs text-muted-foreground md:px-6">No cards</p>
            ) : (
              <ol>
                {cards.map((card) => {
                  const due = dueLabel(card);
                  const carried = carriedOver(card);
                  return (
                    <li key={card.id} data-card-id={card.id} className="border-b border-border">
                      <button
                        type="button"
                        aria-label={cardLabel(card, due, carried)}
                        onClick={() => onOpenCard(card.id)}
                        onKeyDown={(e) => {
                          const move = keyboardMove(e, card, columns);
                          if (!move) return;
                          e.preventDefault();
                          onMove(move);
                        }}
                        className="flex min-h-11 w-full items-center gap-3 px-4 py-2 text-left transition-colors hover:bg-muted/40 focus-visible:bg-muted/40 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring md:min-h-10 md:px-6"
                      >
                        <StatusIcon status={card.status} />
                        <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{card.title}</span>
                        <span className="hidden shrink-0 items-center gap-1 sm:flex" aria-hidden>
                          {card.labels.slice(0, 3).map((l) => (
                            <LabelPill key={l.id} label={l} />
                          ))}
                          {card.labels.length > 3 && (
                            <span className="font-mono text-[10px] text-muted-foreground">
                              +{card.labels.length - 3}
                            </span>
                          )}
                        </span>
                        <CardChips card={card} due={due} carried={carried} labels={false} className="shrink-0" />
                        <span
                          className="hidden w-16 shrink-0 text-right font-mono text-[10px] tabular-nums text-muted-foreground lg:inline"
                          aria-hidden
                        >
                          {timeAgo(card.updated_at, now, true)}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            )}
          </section>
        );
      })}
    </div>
  );
}
