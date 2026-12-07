import { Fragment, type ReactNode } from "react";
import { DndContext, DragOverlay, useDraggable, useDroppable } from "@dnd-kit/core";

import { statusLabel } from "@/lib/kanban-columns";
import { cn } from "@/lib/utils";
import { carriedOver } from "@/lib/weeks";
import type { KanbanCard, KanbanColumn } from "@/types/kanban";
import { cardLabel, keyboardMove, statusColor, timeAgo, type DueLabel, type Move } from "./board-logic";
import { useCardDrag } from "./card-drag";
import { CardChips, ColumnHeading, LabelPill, StatusIcon } from "./kanban-ui";

// BoardList is a board's List view: each column a group of dense rows, in
// board order. Rows open the card and drag between and within groups as
// cards do on the board (press and hold on touch); Alt + arrow keys move them
// too (left and right to the previous or next group).
export function BoardList({
  columns,
  loading,
  dueLabel,
  onOpenCard,
  onMove,
  onDragStart,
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
  onDragStart?: () => void;
  // Absent while nothing can be added (a past week).
  onAddCard?: (columnId: string) => void;
  menu?: (column: KanbanColumn, index: number) => ReactNode;
  columnHeading?: "h2" | "h3";
  className?: string;
}) {
  const now = new Date();
  const drag = useCardDrag({ columns, onMove, onDragStart });
  const onRowKey = (e: React.KeyboardEvent, card: KanbanCard) => {
    const move = keyboardMove(e, card, columns);
    if (!move) return;
    e.preventDefault();
    onMove(move);
  };
  return (
    <DndContext {...drag.context}>
      <div className={cn("min-h-0 flex-1 overflow-y-auto border-t border-border pb-6", className)}>
        {loading &&
          [0, 1, 2].map((i) => (
            <div key={i} className="border-b border-border px-4 py-3 md:px-6" aria-busy="true">
              <div className="h-4 w-56 animate-pulse rounded bg-muted" />
            </div>
          ))}
        {columns.map((column, i) => (
          <Group
            key={column.id}
            column={column}
            draggingId={drag.draggingId}
            dropIndexHere={drag.dropIndexIn(column.id)}
            areaRef={drag.register(column.id)}
            heading={columnHeading}
            onAddCard={onAddCard && (() => onAddCard(column.id))}
            menu={menu?.(column, i)}
          >
            {(column.cards ?? []).map((card) => (
              <Row
                key={card.id}
                card={card}
                due={dueLabel(card)}
                now={now}
                dragged={card.id === drag.draggingId}
                onOpen={onOpenCard}
                onKey={onRowKey}
              />
            ))}
          </Group>
        ))}
      </div>
      {/* No drop animation: the optimistic move already shows the card in its new place. */}
      <DragOverlay dropAnimation={null}>
        {drag.draggingCard && (
          <div className="flex min-h-11 cursor-grabbing items-center gap-3 rounded-md border border-border bg-popover px-4 py-2 shadow-lg ring-1 ring-ring md:min-h-10">
            <StatusIcon status={drag.draggingCard.status} />
            <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{drag.draggingCard.title}</span>
          </div>
        )}
      </DragOverlay>
    </DndContext>
  );
}

// A column's group: its sticky header and rows. The whole group, header
// included, takes drops, so an empty one can be dropped on.
function Group({
  column,
  draggingId,
  dropIndexHere,
  areaRef,
  heading,
  onAddCard,
  menu,
  children,
}: {
  column: KanbanColumn;
  draggingId: string | null;
  dropIndexHere: number | null;
  areaRef: (el: HTMLElement | null) => void;
  heading: "h2" | "h3";
  onAddCard?: () => void;
  menu?: ReactNode;
  children: React.ReactElement<{ card: KanbanCard }>[];
}) {
  const { setNodeRef } = useDroppable({ id: column.id });
  const indicator = <li aria-hidden className="relative z-[1] -my-px h-0.5 bg-primary" />;
  let slot = 0;
  return (
    <section
      ref={(el) => {
        setNodeRef(el);
        areaRef(el);
      }}
      aria-label={`${column.name} (${statusLabel[column.status]})`}
      // A gap between groups, so where one column ends and the next begins
      // reads at a glance.
      className="not-first:mt-5 not-first:border-t not-first:border-border"
    >
      {/* Opaque, not blurred: blur is for fixed chrome only (DESIGN.md). The
          bar down the left edge takes the column's status colour. */}
      <header className="sticky top-0 z-10 flex h-11 items-center gap-2 border-b border-border bg-[color-mix(in_srgb,var(--muted)_80%,var(--background))] pl-4 pr-2 md:h-9 md:pl-6 md:pr-4">
        <span aria-hidden className={cn("absolute inset-y-0 left-0 w-[3px] bg-current", statusColor[column.status])} />
        <ColumnHeading column={column} count={children.length} heading={heading} onAddCard={onAddCard} menu={menu} />
      </header>
      {children.length === 0 && dropIndexHere === null ? (
        <p className="border-b border-border px-4 py-3 text-xs text-muted-foreground md:px-6">No cards</p>
      ) : (
        <ol>
          {children.map((row) => {
            const dragged = row.props.card.id === draggingId;
            const before = !dragged && dropIndexHere === slot ? indicator : null;
            if (!dragged) slot++;
            return (
              <Fragment key={row.props.card.id}>
                {before}
                {row}
              </Fragment>
            );
          })}
          {dropIndexHere !== null && dropIndexHere >= slot && (
            <>
              {indicator}
              {children.length === 0 && <li aria-hidden className="h-11 border-b border-border md:h-10" />}
            </>
          )}
        </ol>
      )}
    </section>
  );
}

function Row({
  card,
  due,
  now,
  dragged,
  onOpen,
  onKey,
}: {
  card: KanbanCard;
  due: DueLabel | null;
  now: Date;
  dragged: boolean;
  onOpen: (id: string) => void;
  onKey: (e: React.KeyboardEvent, card: KanbanCard) => void;
}) {
  const { attributes, listeners, setNodeRef } = useDraggable({ id: card.id });
  const carried = carriedOver(card);
  const facts =
    card.labels.length > 0 || due || carried > 0 || card.description.trim() !== "" || card.column_gone;
  return (
    <li data-card-id={card.id} className="border-b border-border">
      <button
        ref={setNodeRef}
        type="button"
        {...attributes}
        {...listeners}
        aria-label={cardLabel(card, due, carried)}
        onClick={() => onOpen(card.id)}
        onKeyDown={(e) => onKey(e, card)}
        className={cn(
          "flex min-h-11 w-full cursor-grab select-none items-center gap-3 px-4 py-2 text-left transition-[background-color,opacity] [-webkit-touch-callout:none] hover:bg-muted/40 focus-visible:bg-muted/40 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring md:min-h-10 md:px-6",
          dragged && "opacity-40",
        )}
      >
        <StatusIcon status={card.status} className="mt-[3px] self-start sm:mt-0 sm:self-center" />
        {/* On phones the facts drop to a second line, so labels show there too. */}
        <span className="flex min-w-0 flex-1 flex-col gap-1 sm:flex-row sm:items-center sm:gap-3">
          <span className="min-w-0 truncate text-[13px] font-medium sm:flex-1">{card.title}</span>
          {facts && (
            <span className="flex min-w-0 flex-wrap items-center gap-1 sm:shrink-0 sm:flex-nowrap" aria-hidden>
              {card.labels.slice(0, 3).map((l) => (
                <LabelPill key={l.id} label={l} />
              ))}
              {card.labels.length > 3 && (
                <span className="font-mono text-[10px] text-muted-foreground">+{card.labels.length - 3}</span>
              )}
              <CardChips card={card} due={due} carried={carried} labels={false} className="contents" />
            </span>
          )}
        </span>
        <span
          className="hidden w-16 shrink-0 text-right font-mono text-[10px] tabular-nums text-muted-foreground lg:inline"
          aria-hidden
        >
          {timeAgo(card.updated_at, now, true)}
        </span>
      </button>
    </li>
  );
}
