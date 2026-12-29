import { Fragment, memo, type ReactNode } from "react";
import { LayoutGroup, useReducedMotion } from "motion/react";
import { DndContext, DragOverlay, useDraggable, useDroppable } from "@dnd-kit/core";

import { EnterItem } from "@/components/ui/enter-item";
import { statusLabel } from "@/lib/kanban-columns";
import { cn } from "@/lib/utils";
import { carriedOver } from "@/lib/weeks";
import type { KanbanCard, KanbanColumn } from "@/types/kanban";
import { cardLabel, keyboardMove, type DueLabel, type Move } from "./board-logic";
import { useCardDrag } from "./card-drag";
import { useCardTap } from "./card-peek";
import { CardChips, ColumnHeading } from "./kanban-ui";

// A board's columns with their cards, dragged between and within columns
// (or moved with Alt + arrow keys): the board page and This week share it.

// A card is a raised surface on its column: hairline border, inner top
// highlight (DESIGN §4), no outer glow.
const cardClass =
  "min-h-11 w-full rounded-lg border border-border bg-popover px-3 py-2.5 text-left shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]";

// BoardColumns lays out columns side by side and turns drags into moves.
// onMove gets each drop that the caller decides whether to make.
// Memoised: a tap that opens a card changes the page, not this.
export const BoardColumns = memo(function BoardColumns({
  columns,
  loading,
  dueLabel,
  onOpenCard,
  onMove,
  onDragStart,
  onAddCard,
  menu,
  after,
  columnHeading = "h2",
  className,
  onPeekCard,
  selected,
  onToggleSelect,
}: {
  columns: KanbanColumn[];
  loading?: boolean;
  dueLabel: (card: KanbanCard) => DueLabel | null;
  onOpenCard: (id: string) => void;
  // A double tap or Space shows the card's preview.
  onPeekCard?: (id: string) => void;
  // The cards picked for a bulk change, and picking one (Shift+click, x).
  selected?: ReadonlySet<string>;
  onToggleSelect?: (id: string) => void;
  onMove: (move: Move) => void;
  onDragStart?: () => void;
  // Absent while nothing can be added (a past week).
  onAddCard?: (columnId: string) => void;
  menu?: (column: KanbanColumn, index: number) => ReactNode;
  // What follows the last column, such as Add column.
  after?: ReactNode;
  // Columns are headed one level below their board: h2 on a board's page,
  // h3 where the board itself has an h2 (This week).
  columnHeading?: "h2" | "h3";
  className?: string;
}) {
  const drag = useCardDrag({ columns, onMove, onDragStart });
  const handleCardKey = (e: React.KeyboardEvent, card: KanbanCard) => {
    const move = keyboardMove(e, card, columns);
    if (!move) return;
    e.preventDefault();
    onMove(move);
  };
  // A card moved by key, menu or the bulk bar glides to its new column. A
  // card being dragged has no shared id, so a drop lands with no glide: it
  // is already where it was let go.
  const glides = () => !drag.draggingId;

  return (
    <DndContext {...drag.context}>
      {/* Phones: one column per swipe, snapping into place, with the next
          column's edge in view so what's beside it stays in the corner of
          your eye. */}
      <LayoutGroup>
      <div
        className={cn(
          "flex min-h-0 flex-1 snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto overscroll-x-contain px-4 pb-4 md:snap-none md:px-6",
          className,
        )}
      >
        {loading &&
          [0, 1, 2].map((i) => (
            <div
              key={i}
              className="h-64 w-[85vw] max-w-80 shrink-0 animate-pulse rounded-xl bg-muted/40 md:w-[300px]"
              aria-busy="true"
            />
          ))}
        {columns.map((column, i) => (
          <ColumnView
            key={column.id}
            column={column}
            draggingId={drag.draggingId}
            dropIndexHere={drag.dropIndexIn(column.id)}
            listRef={drag.register(column.id)}
            onOpenCard={onOpenCard}
            onCardKey={handleCardKey}
            dueLabel={dueLabel}
            onAddCard={onAddCard && (() => onAddCard(column.id))}
            menu={menu?.(column, i)}
            heading={columnHeading}
            onPeekCard={onPeekCard}
            selected={selected}
            onToggleSelect={onToggleSelect}
            glides={glides}
          />
        ))}
        {after}
      </div>
      </LayoutGroup>
      {/* No drop animation: the optimistic move already shows the card in its new place. */}
      <DragOverlay dropAnimation={null}>
        {drag.draggingCard && (
          <div className={cn(cardClass, "rotate-[1.5deg] cursor-grabbing shadow-lg ring-1 ring-ring")}>
            <span className="line-clamp-3 break-words text-[13px] font-medium leading-snug">
              {drag.draggingCard.title}
            </span>
          </div>
        )}
      </DragOverlay>
    </DndContext>
  );
});

function ColumnView({
  column,
  draggingId,
  dropIndexHere,
  listRef,
  onOpenCard,
  onCardKey,
  dueLabel,
  onAddCard,
  menu,
  heading,
  onPeekCard,
  selected,
  onToggleSelect,
  glides,
}: {
  column: KanbanColumn;
  draggingId: string | null;
  dropIndexHere: number | null;
  listRef: (el: HTMLOListElement | null) => void;
  onOpenCard: (id: string) => void;
  onCardKey: (e: React.KeyboardEvent, card: KanbanCard) => void;
  dueLabel: (card: KanbanCard) => DueLabel | null;
  // Absent while a past week is shown: nothing is planned into it.
  onAddCard?: () => void;
  menu?: React.ReactNode;
  heading: "h2" | "h3";
  onPeekCard?: (id: string) => void;
  selected?: ReadonlySet<string>;
  onToggleSelect?: (id: string) => void;
  glides: () => boolean;
}) {
  const { setNodeRef } = useDroppable({ id: column.id });
  const cards = column.cards ?? [];
  const overdue = cards.filter((c) => dueLabel(c)?.overdue).length;
  const indicator = <li aria-hidden className="-my-[3px] h-0.5 rounded-full bg-primary" />;
  let slot = 0;

  return (
    <section
      ref={setNodeRef}
      aria-label={`${column.name} (${statusLabel[column.status]})`}
      className="group/column flex w-[85vw] max-w-80 shrink-0 snap-start snap-always flex-col rounded-xl bg-muted/25 md:w-[300px]"
    >
      <header className="flex items-center gap-2 py-1 pl-3 pr-1">
        <ColumnHeading column={column} count={cards.length} heading={heading} onAddCard={onAddCard} menu={menu} overdue={overdue} />
      </header>

      <ol ref={listRef} className="flex min-h-24 flex-1 flex-col gap-1.5 overflow-y-auto px-1.5 pb-1.5">
        {cards.map((card, index) => {
          const dragged = card.id === draggingId;
          const before = !dragged && dropIndexHere === slot ? indicator : null;
          if (!dragged) slot++;
          return (
            <Fragment key={card.id}>
              {before}
              <CardItem
                card={card}
                index={index}
                due={dueLabel(card)}
                carried={carriedOver(card)}
                dragged={dragged}
                onOpen={onOpenCard}
                onKey={onCardKey}
                onPeek={onPeekCard}
                selected={!!selected?.has(card.id)}
                onToggleSelect={onToggleSelect}
                glide={glides()}
              />
            </Fragment>
          );
        })}
        {dropIndexHere !== null && dropIndexHere >= slot && indicator}
        {cards.length === 0 && dropIndexHere === null && (
          <li
            aria-hidden
            className="flex h-20 items-center justify-center rounded-lg border border-dashed border-border text-xs text-muted-foreground"
          >
            No cards
          </li>
        )}
      </ol>
    </section>
  );
}

function CardItem({
  card,
  index,
  due,
  carried,
  dragged,
  onOpen,
  onKey,
  onPeek,
  selected,
  onToggleSelect,
  glide,
}: {
  card: KanbanCard;
  // index places the card in its column's entrance cascade.
  index: number;
  due: DueLabel | null;
  // How many times the card has carried over on a weekly board.
  carried: number;
  dragged: boolean;
  onOpen: (id: string) => void;
  onKey: (e: React.KeyboardEvent, card: KanbanCard) => void;
  onPeek?: (id: string) => void;
  selected: boolean;
  onToggleSelect?: (id: string) => void;
  glide: boolean;
}) {
  const { attributes, listeners, setNodeRef } = useDraggable({ id: card.id });
  const tap = useCardTap({ id: card.id, onOpen, onPeek, onToggleSelect });
  const reduce = useReducedMotion();
  return (
    // Cards around a move close up or make room by sliding; a card a key or
    // menu moved glides across to its new column.
    <EnterItem index={index} data-card-id={card.id} layout layoutId={glide && !reduce ? `card-${card.id}` : undefined}>
      <button
        ref={setNodeRef}
        type="button"
        {...attributes}
        {...listeners}
        onClick={tap.onClick}
        onKeyDown={(e) => {
          if (!tap.onKeyDown(e)) onKey(e, card);
        }}
        aria-label={cardLabel(card, due, carried)}
        aria-pressed={onToggleSelect ? selected : undefined}
        className={cn(
          cardClass,
          "block cursor-grab select-none transition-[border-color,background-color,opacity] [-webkit-touch-callout:none] hover:border-foreground/20 active:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          selected && "border-primary/70 bg-[color-mix(in_srgb,var(--primary)_8%,var(--popover))] hover:border-primary",
          dragged && "opacity-40",
        )}
      >
        <span className="line-clamp-3 break-words text-[13px] font-medium leading-snug">{card.title}</span>
        <CardChips card={card} due={due} carried={carried} className="mt-2" />
      </button>
    </EnterItem>
  );
}
