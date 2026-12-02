import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import {
  DndContext,
  DragOverlay,
  MouseSensor,
  TouchSensor,
  pointerWithin,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
  type DragMoveEvent,
  type DragStartEvent,
  type UniqueIdentifier,
} from "@dnd-kit/core";

import { Button } from "@/components/ui/button";
import { EnterItem } from "@/components/ui/enter-item";
import { statusLabel } from "@/lib/kanban-columns";
import { cn } from "@/lib/utils";
import { carriedOver } from "@/lib/weeks";
import { dropIndex } from "@/pages/dashboard/kanban/drop";
import type { KanbanCard, KanbanColumn, KanbanStatus } from "@/types/kanban";
import { Plus } from "lucide-react";

// A board's columns with their cards, dragged between and within columns
// (or moved with Alt + arrow keys): the board page and This week share it.

const statusDot: Record<KanbanStatus, string> = {
  todo: "bg-muted-foreground",
  in_progress: "bg-primary",
  done: "bg-[var(--chart-2)]",
};

// Move puts a card in a column, at its slot among that column's cards.
export type Move = { cardId: string; columnId: string; index: number };

// DueLabel is how a card shows its due on the board.
export type DueLabel = { text: string; overdue: boolean };
type DropTarget = { columnId: string; index: number };

const labelChipClass =
  "max-w-full truncate rounded-full border border-border px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground";

const cardClass =
  "min-h-11 w-full rounded-lg border border-border bg-background px-3 py-2 text-left text-sm shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]";

// clientY of the mouse press or first touch that started a drag.
function pointerY(event: Event): number {
  if ("touches" in event) return (event as TouchEvent).touches[0]?.clientY ?? 0;
  return (event as MouseEvent).clientY;
}

// BoardColumns lays out columns side by side and turns drags into moves.
// onMove gets each drop that the caller decides whether to make.
export function BoardColumns({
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
  // What follows the last column, such as Add column.
  after?: ReactNode;
  // Columns are headed one level below their board: h2 on a board's page,
  // h3 where the board itself has an h2 (This week).
  columnHeading?: "h2" | "h3";
  className?: string;
}) {
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<DropTarget | null>(null);
  // The pointer's clientY during a drag. Tracked directly rather than as
  // start + dnd-kit's delta, which also counts any auto-scroll since the drag
  // began and so drifts from the viewport rects the drop slot is measured in.
  const dragPointerY = useRef(0);
  // Each column's card list, measured to find the slot under the pointer.
  const lists = useRef(new Map<string, HTMLElement>());

  // Mouse drags start after 5px of movement, so a click still opens the
  // editor. Touch drags start after a short press-and-hold, so a swipe
  // still scrolls the columns.
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
  );

  // Alt+arrows move the focused card: up/down within its column, left/right
  // to the neighbouring column at the same height.
  const handleCardKey = (e: React.KeyboardEvent, card: KanbanCard) => {
    if (!e.altKey) return;
    const col = columns.findIndex((c) => c.id === card.column_id);
    const index = (columns[col]?.cards ?? []).findIndex((k) => k.id === card.id);
    const target =
      e.key === "ArrowUp"
        ? { col, index: index - 1 }
        : e.key === "ArrowDown"
          ? { col, index: index + 1 }
          : e.key === "ArrowLeft"
            ? { col: col - 1, index }
            : e.key === "ArrowRight"
              ? { col: col + 1, index }
              : null;
    if (!target || target.index < 0 || !columns[target.col]) return;
    e.preventDefault();
    onMove({ cardId: card.id, columnId: columns[target.col].id, index: target.index });
  };

  // Capture on window runs before dnd-kit's own move handling for the same
  // event, so the slot is computed from this move, not the last one.
  useEffect(() => {
    if (!draggingId) return;
    const onMouse = (e: MouseEvent) => {
      dragPointerY.current = e.clientY;
    };
    const onTouch = (e: TouchEvent) => {
      if (e.touches[0]) dragPointerY.current = e.touches[0].clientY;
    };
    window.addEventListener("mousemove", onMouse, { capture: true });
    window.addEventListener("touchmove", onTouch, { capture: true, passive: true });
    return () => {
      window.removeEventListener("mousemove", onMouse, { capture: true });
      window.removeEventListener("touchmove", onTouch, { capture: true });
    };
  }, [draggingId]);

  const endDrag = () => {
    setDraggingId(null);
    setDropTarget(null);
  };

  // The drop the pointer is over: the column under it, and the slot among
  // that column's cards with the dragged one left out (the index coreban's
  // move takes).
  const dropTargetOf = (e: DragMoveEvent | DragEndEvent): DropTarget | null => {
    if (!e.over) return null;
    const columnId = String(e.over.id);
    const mids = Array.from(lists.current.get(columnId)?.querySelectorAll<HTMLElement>("[data-card-id]") ?? [])
      .filter((el) => el.dataset.cardId !== e.active.id)
      .map((el) => {
        const r = el.getBoundingClientRect();
        return r.top + r.height / 2;
      });
    return { columnId, index: dropIndex(mids, dragPointerY.current) };
  };

  const handleDragStart = (e: DragStartEvent) => {
    dragPointerY.current = pointerY(e.activatorEvent);
    onDragStart?.();
    setDraggingId(String(e.active.id));
  };

  const handleDragMove = (e: DragMoveEvent) => {
    const next = dropTargetOf(e);
    setDropTarget((t) => (t?.columnId === next?.columnId && t?.index === next?.index ? t : next));
  };

  const handleDragEnd = (e: DragEndEvent) => {
    const target = dropTargetOf(e);
    if (target) onMove({ cardId: String(e.active.id), ...target });
    endDrag();
  };

  const cardTitle = (id: UniqueIdentifier) =>
    columns.flatMap((c) => c.cards ?? []).find((k) => k.id === id)?.title ?? "card";
  const columnName = (id: UniqueIdentifier) => columns.find((c) => c.id === id)?.name ?? "column";
  const announcements: Announcements = {
    onDragStart: ({ active }) => `Picked up ${cardTitle(active.id)}.`,
    onDragOver: ({ active, over }) =>
      over
        ? `${cardTitle(active.id)} is over ${columnName(over.id)}.`
        : `${cardTitle(active.id)} is not over a column.`,
    onDragEnd: ({ active, over }) =>
      over ? `Dropped ${cardTitle(active.id)} in ${columnName(over.id)}.` : `Dropped ${cardTitle(active.id)}.`,
    onDragCancel: ({ active }) => `Stopped moving ${cardTitle(active.id)}.`,
  };
  const draggingCard = draggingId ? columns.flatMap((c) => c.cards ?? []).find((k) => k.id === draggingId) : undefined;

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={pointerWithin}
      onDragStart={handleDragStart}
      onDragMove={handleDragMove}
      onDragEnd={handleDragEnd}
      onDragCancel={endDrag}
      accessibility={{
        announcements,
        screenReaderInstructions: {
          draggable: "Open the card to edit it. Alt + arrow keys move it between and within columns.",
        },
      }}
    >
      <div
        className={cn(
          "flex min-h-0 flex-1 snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-4 md:snap-none md:px-6",
          className,
        )}
      >
        {loading &&
          [0, 1, 2].map((i) => (
            <div
              key={i}
              className="h-64 w-[85vw] max-w-80 shrink-0 animate-pulse rounded-xl bg-muted md:w-72"
              aria-busy="true"
            />
          ))}
        {columns.map((column, i) => (
          <ColumnView
            key={column.id}
            column={column}
            draggingId={draggingId}
            dropIndexHere={dropTarget?.columnId === column.id ? dropTarget.index : null}
            listRef={(el) => {
              if (el) lists.current.set(column.id, el);
              else lists.current.delete(column.id);
            }}
            onOpenCard={onOpenCard}
            onCardKey={handleCardKey}
            dueLabel={dueLabel}
            onAddCard={onAddCard && (() => onAddCard(column.id))}
            menu={menu?.(column, i)}
            heading={columnHeading}
          />
        ))}
        {after}
      </div>
      {/* No drop animation: the optimistic move already shows the card in its new place. */}
      <DragOverlay dropAnimation={null}>
        {draggingCard && (
          <div className={cn(cardClass, "cursor-grabbing ring-2 ring-ring")}>
            <span className="line-clamp-3 break-words">{draggingCard.title}</span>
          </div>
        )}
      </DragOverlay>
    </DndContext>
  );
}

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
}) {
  const Heading = heading;
  const { setNodeRef } = useDroppable({ id: column.id });
  const cards = column.cards ?? [];
  const indicator = <li aria-hidden className="h-0.5 rounded-full bg-primary" />;
  let slot = 0;

  return (
    <section
      ref={setNodeRef}
      aria-label={`${column.name} (${statusLabel[column.status]})`}
      className="flex w-[85vw] max-w-80 shrink-0 snap-start flex-col rounded-xl border border-border bg-muted/30 md:w-72"
    >
      <header className="flex items-center gap-2 pb-1 pl-3 pr-1 pt-1">
        <span className={cn("h-2 w-2 shrink-0 rounded-full", statusDot[column.status])} aria-hidden />
        <Heading className="flex-1 truncate text-sm font-semibold">{column.name}</Heading>
        <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
          {statusLabel[column.status]} · <span className="tabular-nums">{cards.length}</span>
        </span>
        {onAddCard && (
          <Button
            variant="ghost"
            size="icon"
            className="min-h-11 min-w-11"
            aria-label={`Add a card to ${column.name}`}
            onClick={onAddCard}
          >
            <Plus className="h-4 w-4" />
          </Button>
        )}
        {menu}
      </header>

      <ol ref={listRef} className="flex min-h-16 flex-1 flex-col gap-2 overflow-y-auto px-2 pb-2">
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
              />
            </Fragment>
          );
        })}
        {dropIndexHere !== null && dropIndexHere >= slot && indicator}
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
}) {
  const { attributes, listeners, setNodeRef } = useDraggable({ id: card.id });
  return (
    <EnterItem index={index} data-card-id={card.id}>
      <button
        ref={setNodeRef}
        type="button"
        {...attributes}
        {...listeners}
        onClick={() => onOpen(card.id)}
        onKeyDown={(e) => onKey(e, card)}
        aria-label={[
          card.title,
          statusLabel[card.status],
          due && `${due.text}${due.overdue ? ", overdue" : ""}`,
          carried > 0 && `carried over ${carried === 1 ? "once" : `${carried} times`}`,
          card.labels.length > 0 && `labels ${card.labels.map((l) => l.name).join(", ")}`,
          card.column_gone && "its column was deleted, so it is in the first column",
        ]
          .filter(Boolean)
          .join(", ")}
        className={cn(
          cardClass,
          "cursor-grab select-none transition-opacity [-webkit-touch-callout:none] hover:border-foreground/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          dragged && "opacity-40",
        )}
      >
        {card.labels.length > 0 && (
          <span className="mb-1 flex flex-wrap gap-1" aria-hidden>
            {card.labels.map((l) => (
              <span key={l.id} className={labelChipClass}>
                {l.name}
              </span>
            ))}
          </span>
        )}
        <span className="line-clamp-3 break-words">{card.title}</span>
        {(due || carried > 0 || card.description.trim() !== "" || card.column_gone) && (
          <span className="mt-1 flex flex-wrap gap-x-3 font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
            {carried > 0 && (
              <span className="tabular-nums text-amber-600 dark:text-amber-400">Carried over ×{carried}</span>
            )}
            {due && <span className={cn("tabular-nums", due.overdue && "text-destructive")}>{due.text}</span>}
            {card.description.trim() !== "" && <span>Notes</span>}
            {card.column_gone && <span className="text-destructive">Column gone</span>}
          </span>
        )}
      </button>
    </EnterItem>
  );
}
