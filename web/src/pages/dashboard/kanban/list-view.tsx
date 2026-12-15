import { Fragment, type ReactNode } from "react";
import { DndContext, DragOverlay, useDraggable, useDroppable } from "@dnd-kit/core";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { statusLabel } from "@/lib/kanban-columns";
import { cn } from "@/lib/utils";
import { carriedOver } from "@/lib/weeks";
import type { KanbanCard, KanbanColumn } from "@/types/kanban";
import {
  cardLabel,
  horizonOf,
  horizons,
  keyboardMove,
  statusColor,
  timeAgo,
  type DueLabel,
  type ListGroup,
  type Move,
} from "./board-logic";
import { useCardDrag } from "./card-drag";
import { useCardTap } from "./card-peek";
import { CardChips, ColumnHeading, LabelPill, StatusIcon } from "./kanban-ui";

// BoardList is a board's List view: dense rows grouped by status (each
// column a group, in board order) or by when they're due. Grouped by
// status, rows open the card and drag between and within groups as cards do
// on the board (press and hold on touch); Alt + arrow keys move them too.
// Either way, a row's status icon is a menu that moves it to any column.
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
  group = "status",
  today,
  onPeekCard,
  selected,
  onToggleSelect,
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
  group?: ListGroup;
  // Today (YYYY-MM-DD, the owner's zone): what grouping by when reads from.
  today?: string;
  onPeekCard?: (id: string) => void;
  selected?: ReadonlySet<string>;
  onToggleSelect?: (id: string) => void;
}) {
  const now = new Date();
  const drag = useCardDrag({ columns, onMove, onDragStart });
  const onRowKey = (e: React.KeyboardEvent, card: KanbanCard) => {
    const move = keyboardMove(e, card, columns);
    if (!move) return;
    e.preventDefault();
    onMove(move);
  };
  const setColumn = (card: KanbanCard, columnId: string) => {
    if (card.column_id !== columnId) onMove({ cardId: card.id, columnId, index: Number.MAX_SAFE_INTEGER });
  };
  const row = (card: KanbanCard, draggable: boolean) => (
    <Row
      key={card.id}
      card={card}
      due={dueLabel(card)}
      now={now}
      draggable={draggable}
      dragged={card.id === drag.draggingId}
      columns={columns}
      onSetColumn={(columnId) => setColumn(card, columnId)}
      onOpen={onOpenCard}
      onKey={onRowKey}
      onPeek={onPeekCard}
      selected={!!selected?.has(card.id)}
      onToggleSelect={onToggleSelect}
    />
  );

  if (group === "when" && today) {
    const cards = columns.flatMap((c) => c.cards ?? []);
    return (
      <div className={cn("min-h-0 flex-1 overflow-y-auto border-t border-border pb-6", className)}>
        {horizons.map((h) => {
          const rows = cards.filter((c) => horizonOf(c, today) === h.key);
          if (rows.length === 0) return null;
          return (
            <section key={h.key} aria-label={h.name} className="not-first:mt-5 not-first:border-t not-first:border-border">
              <header
                className={cn(
                  "sticky top-0 z-10 flex h-11 items-center gap-2 border-b border-border bg-[color-mix(in_srgb,var(--muted)_80%,var(--background))] pl-4 pr-2 md:h-9 md:pl-6 md:pr-4",
                  h.key === "overdue" ? "text-destructive" : h.key === "today" ? "text-[var(--chart-4)]" : "text-foreground",
                )}
              >
                {(h.key === "overdue" || h.key === "today") && (
                  <span aria-hidden className="absolute inset-y-0 left-0 w-[3px] bg-current" />
                )}
                <h2 className="text-[13px] font-semibold">{h.name}</h2>
                <span className="font-mono text-xs tabular-nums text-muted-foreground">{rows.length}</span>
              </header>
              <ol>{rows.map((c) => row(c, false))}</ol>
            </section>
          );
        })}
        {!loading && cards.length === 0 && <p className="px-4 py-3 text-xs text-muted-foreground md:px-6">No cards</p>}
      </div>
    );
  }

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
            overdue={(column.cards ?? []).filter((c) => dueLabel(c)?.overdue).length}
          >
            {(column.cards ?? []).map((card) => row(card, true))}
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
  overdue,
  children,
}: {
  column: KanbanColumn;
  draggingId: string | null;
  dropIndexHere: number | null;
  areaRef: (el: HTMLElement | null) => void;
  heading: "h2" | "h3";
  onAddCard?: () => void;
  menu?: ReactNode;
  overdue: number;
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
        <ColumnHeading
          column={column}
          count={children.length}
          heading={heading}
          onAddCard={onAddCard}
          menu={menu}
          overdue={overdue}
        />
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
  draggable,
  dragged,
  columns,
  onSetColumn,
  onOpen,
  onKey,
  onPeek,
  selected,
  onToggleSelect,
}: {
  card: KanbanCard;
  due: DueLabel | null;
  now: Date;
  draggable: boolean;
  dragged: boolean;
  columns: KanbanColumn[];
  onSetColumn: (columnId: string) => void;
  onOpen: (id: string) => void;
  onKey: (e: React.KeyboardEvent, card: KanbanCard) => void;
  onPeek?: (id: string) => void;
  selected: boolean;
  onToggleSelect?: (id: string) => void;
}) {
  const { attributes, listeners, setNodeRef } = useDraggable({ id: card.id, disabled: !draggable });
  const tap = useCardTap({ id: card.id, onOpen, onPeek, onToggleSelect });
  const carried = carriedOver(card);
  const facts =
    card.labels.length > 0 || due || carried > 0 || card.description.trim() !== "" || card.column_gone;
  return (
    <li
      data-card-id={card.id}
      className={cn(
        "flex items-stretch border-b border-border transition-[background-color,opacity]",
        selected && "bg-[color-mix(in_srgb,var(--primary)_8%,transparent)]",
        dragged && "opacity-40",
      )}
    >
      {/* The status icon is its own button: a tap picks the card's column. */}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label={`Status: ${statusLabel[card.status]}. Change`}
            className="grid w-11 shrink-0 place-items-center self-stretch pl-1 hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring md:w-12 md:pl-3"
          >
            <StatusIcon status={card.status} className="h-4 w-4 md:h-3.5 md:w-3.5" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-52">
          <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Move to</DropdownMenuLabel>
          <DropdownMenuSeparator />
          {columns.map((c) => (
            <DropdownMenuItem
              key={c.id}
              className="min-h-11 gap-2 md:min-h-8"
              disabled={c.id === card.column_id}
              onSelect={() => onSetColumn(c.id)}
            >
              <StatusIcon status={c.status} />
              <span className="truncate">{c.name}</span>
              {c.id === card.column_id && <span className="ml-auto text-[11px] text-muted-foreground">now</span>}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <button
        ref={setNodeRef}
        type="button"
        {...attributes}
        {...listeners}
        aria-label={cardLabel(card, due, carried)}
        aria-pressed={onToggleSelect ? selected : undefined}
        onClick={tap.onClick}
        onKeyDown={(e) => {
          if (!tap.onKeyDown(e)) onKey(e, card);
        }}
        className={cn(
          "flex min-h-11 min-w-0 flex-1 select-none items-center gap-3 py-2 pl-1 pr-4 text-left [-webkit-touch-callout:none] hover:bg-muted/40 focus-visible:bg-muted/40 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring md:min-h-10 md:pr-6",
          draggable && "cursor-grab",
        )}
      >
        {/* On phones the facts drop to a second line; on wider screens they
            follow the title, not the far edge, so the eye doesn't travel. */}
        <span className="flex min-w-0 flex-1 flex-col gap-0.5 sm:flex-row sm:items-center sm:gap-4">
          <span className="min-w-0 truncate text-[13px] font-medium">{card.title}</span>
          {facts && (
            <span className="flex min-w-0 flex-wrap items-center gap-x-2.5 sm:shrink-0 sm:flex-nowrap" aria-hidden>
              {card.labels.slice(0, 3).map((l) => (
                <LabelPill key={l.id} label={l} outlined />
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
