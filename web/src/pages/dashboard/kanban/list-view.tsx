import { Fragment, memo, useState, type ReactNode } from "react";
import { DndContext, DragOverlay, useDraggable, useDroppable } from "@dnd-kit/core";
import { ChevronRight, Plus } from "lucide-react";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { dateGroups } from "@/lib/date-groups";
import { clockLabel } from "@/lib/format";
import { statusLabel } from "@/lib/kanban-columns";
import { cn } from "@/lib/utils";
import { carriedOver } from "@/lib/weeks";
import type { KanbanCard, KanbanColumn } from "@/types/kanban";
import {
  cardLabel,
  keyboardMove,
  openBlockers,
  readFolded,
  saveFolded,
  type DueLabel,
  type ListGroup,
  type Move,
} from "./board-logic";
import { useCardDrag } from "./card-drag";
import { useCardTap } from "./card-peek";
import { BlockedChip, CarriedChip, LabelDot, LabelPill, MetaChip, ParentChip, StatusIcon, SubtasksChip } from "./kanban-ui";

// BoardList is a board's List view (coregateway#293): a row a card: its
// status and title, the date and labels, in groups by status (each column a group, in
// board order) or by date (lib/date-groups.ts). A group folds, and stays
// folded on this device. Grouped by status, rows drag between and within
// groups as cards do on the board (press and hold on touch); Alt + arrow
// keys move them too. Either way, a row's status icon is a menu that moves
// it to any column.
// Memoised: a tap that opens a card changes the page, not this.
export const BoardList = memo(function BoardList({
  boardId,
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
  boardId: string;
  columns: KanbanColumn[];
  loading?: boolean;
  dueLabel: (card: KanbanCard) => DueLabel | null;
  onOpenCard: (id: string) => void;
  onMove: (move: Move) => void;
  onDragStart?: () => void;
  // Starts a card in a column or on a day. Absent while nothing can be
  // added (a past week).
  onAddCard?: (columnId?: string, date?: string) => void;
  menu?: (column: KanbanColumn, index: number) => ReactNode;
  columnHeading?: "h2" | "h3";
  className?: string;
  group?: ListGroup;
  // Today (YYYY-MM-DD, the owner's zone): what grouping by date reads from.
  today?: string;
  onPeekCard?: (id: string) => void;
  selected?: ReadonlySet<string>;
  onToggleSelect?: (id: string) => void;
}) {
  const drag = useCardDrag({ columns, onMove, onDragStart });
  const [folded, setFolded] = useState(() => readFolded(boardId));
  const toggle = (key: string) =>
    setFolded((f) => {
      const next = new Set(f);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      saveFolded(boardId, next);
      return next;
    });
  const onRowKey = (e: React.KeyboardEvent, card: KanbanCard) => {
    const move = keyboardMove(e, card, columns);
    if (!move) return;
    e.preventDefault();
    onMove(move);
  };
  const setColumn = (card: KanbanCard, columnId: string) => {
    if (card.column_id !== columnId) onMove({ cardId: card.id, columnId, index: Number.MAX_SAFE_INTEGER });
  };
  // day: the row is under that day's heading, which says its date already.
  const row = (card: KanbanCard, draggable: boolean, day?: string) => (
    <Row
      key={card.id}
      card={card}
      due={dueLabel(card)}
      day={day}
      today={today}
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
  const scroller = cn("min-h-0 flex-1 overflow-y-auto px-2 pb-8 pt-2 md:px-4", className);

  if (group === "when" && today) {
    const cards = columns.flatMap((c) => c.cards ?? []);
    return (
      <div className={scroller}>
        {loading && <Skeleton />}
        {dateGroups(cards, today).map((g) => (
          <section key={g.key} aria-label={g.name} className="not-first:mt-3">
            <GroupHeader
              name={g.name}
              count={g.cards.length}
              heading={columnHeading}
              open={!folded.has(g.key)}
              onToggle={() => toggle(g.key)}
              tone={g.key === "overdue" ? "text-destructive" : g.key === "today" ? "text-[var(--chart-4)]" : undefined}
              onAdd={onAddCard && (g.day || g.key === "none") ? () => onAddCard(undefined, g.day) : undefined}
              addLabel={g.day ? `Add a card for ${g.name}` : "Add a card with no date"}
            />
            {!folded.has(g.key) && <ol>{g.cards.map((c) => row(c, false, g.day))}</ol>}
          </section>
        ))}
        {!loading && cards.length === 0 && <p className="px-3 py-3 text-xs text-muted-foreground">No cards</p>}
      </div>
    );
  }

  return (
    <DndContext {...drag.context}>
      <div className={scroller}>
        {loading && <Skeleton />}
        {columns.map((column, i) => (
          <Group
            key={column.id}
            column={column}
            draggingId={drag.draggingId}
            dropIndexHere={drag.dropIndexIn(column.id)}
            areaRef={drag.register(column.id)}
            heading={columnHeading}
            open={!folded.has(column.id)}
            onToggle={() => toggle(column.id)}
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
          <div className="flex min-h-11 cursor-grabbing items-center gap-3 rounded-md border border-border bg-popover px-4 py-2 shadow-lg ring-1 ring-ring md:min-h-9">
            <StatusIcon status={drag.draggingCard.status} />
            <span className="min-w-0 flex-1 truncate text-sm md:text-[13px]">{drag.draggingCard.title}</span>
          </div>
        )}
      </DragOverlay>
    </DndContext>
  );
});

const Skeleton = () => (
  <div aria-busy="true" className="grid gap-3 px-3 py-2">
    {["w-56", "w-40", "w-64"].map((w) => (
      <div key={w} className={cn("h-4 animate-pulse rounded bg-muted", w)} />
    ))}
  </div>
);

// GroupHeader is a group's quiet bar: folding it, what it is, how many, and
// adding to it. It sticks while its rows scroll, so it is opaque, not
// blurred (DESIGN.md).
function GroupHeader({
  icon,
  name,
  count,
  heading: Heading,
  open,
  onToggle,
  tone,
  note,
  onAdd,
  addLabel,
  menu,
}: {
  icon?: ReactNode;
  name: string;
  count: number;
  heading: "h2" | "h3";
  open: boolean;
  onToggle: () => void;
  tone?: string;
  note?: ReactNode;
  onAdd?: () => void;
  addLabel?: string;
  menu?: ReactNode;
}) {
  return (
    <header className="group/head sticky top-0 z-10 flex h-10 items-center rounded-lg bg-[color-mix(in_srgb,var(--muted)_55%,var(--background))] pr-1 md:h-8">
      <Heading className="flex h-full min-w-0 flex-1">
        <button
          type="button"
          aria-expanded={open}
          onClick={onToggle}
          className="flex min-w-0 flex-1 items-center gap-2 rounded-lg pl-2 text-left text-[13px] font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        >
          <ChevronRight className={cn("h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform", open && "rotate-90")} aria-hidden />
          {icon}
          <span className={cn("truncate", tone)}>{name}</span>
          <span className="font-mono text-xs font-normal tabular-nums text-muted-foreground">{count}</span>
          {note}
        </button>
      </Heading>
      {onAdd && (
        <button
          type="button"
          aria-label={addLabel}
          title={addLabel}
          onClick={onAdd}
          className="grid h-10 w-10 shrink-0 place-items-center rounded-md text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:h-7 md:w-7"
        >
          <Plus className="h-4 w-4" aria-hidden />
        </button>
      )}
      {/* A column's own menu waits for the pointer; a phone always has it. */}
      {menu && (
        <span className="contents md:[&>button]:opacity-0 md:[&>button]:transition-opacity md:group-focus-within/head:[&>button]:opacity-100 md:group-hover/head:[&>button]:opacity-100 md:[&>button[data-state=open]]:opacity-100">
          {menu}
        </span>
      )}
    </header>
  );
}

// A column's group: its header and rows. The whole group, header included,
// takes drops, so an empty or folded one can be dropped on.
function Group({
  column,
  draggingId,
  dropIndexHere,
  areaRef,
  heading,
  open,
  onToggle,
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
  open: boolean;
  onToggle: () => void;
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
      className={cn("rounded-lg not-first:mt-3", !open && dropIndexHere !== null && "ring-2 ring-primary")}
    >
      <GroupHeader
        icon={<StatusIcon status={column.status} />}
        name={column.name}
        count={children.length}
        heading={heading}
        open={open}
        onToggle={onToggle}
        note={
          overdue > 0 && (
            <span className="truncate text-[11px] font-normal tabular-nums text-destructive">{overdue} overdue</span>
          )
        }
        onAdd={onAddCard}
        addLabel={`Add a card to ${column.name}`}
        menu={menu}
      />
      {open && (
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
              {children.length === 0 && <li aria-hidden className="h-11 md:h-9" />}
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
  day,
  today,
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
  day?: string;
  today?: string;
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
  // Under its own day a row says only its time.
  const time = card.due && "at" in card.due ? clockLabel(card.due.at.slice(11, 16)) : "";
  const when = !due ? "" : day && !card.due?.start ? time : (due.short ?? due.text);
  const isToday = !day && card.status !== "done" && !!card.due && ("at" in card.due ? card.due.at.slice(0, 10) : card.due.date) === today;
  const whenTone = due?.overdue ? "text-destructive" : isToday ? "text-[var(--chart-4)]" : "text-muted-foreground";
  const subtasks = (card.subtasks?.length ?? 0) > 0;
  const parent = card.parent_id && card.parent?.title;
  const facts = openBlockers(card).length > 0 || subtasks || !!parent || carried > 0 || !!card.column_gone;
  return (
    <li
      data-card-id={card.id}
      className={cn(
        "flex items-stretch rounded-lg transition-[background-color,opacity] hover:bg-muted/40",
        // The whole row is outlined, its status too, so the outline has room
        // around the title.
        "has-[[data-open]:focus-visible:not([data-quiet])]:bg-muted/40 has-[[data-open]:focus-visible:not([data-quiet])]:ring-2 has-[[data-open]:focus-visible:not([data-quiet])]:ring-inset has-[[data-open]:focus-visible:not([data-quiet])]:ring-ring",
        selected && "bg-[color-mix(in_srgb,var(--primary)_10%,transparent)]",
        dragged && "opacity-40",
      )}
    >
      {/* The status icon is its own button: a tap picks the card's column. */}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label={`Status: ${statusLabel[card.status]}. Change`}
            title={`${statusLabel[card.status]}: change`}
            className="flex w-11 shrink-0 justify-center rounded-lg pt-[15px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring md:w-9 md:pt-[11px]"
          >
            <StatusIcon status={card.status} className="h-[18px] w-[18px] md:h-3.5 md:w-3.5" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-52">
          <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Move to</DropdownMenuLabel>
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
        data-open=""
        // On a row that can't be dragged they would call it disabled.
        {...(draggable && attributes)}
        {...(draggable && listeners)}
        aria-label={cardLabel(card, due, carried)}
        aria-pressed={onToggleSelect ? selected : undefined}
        onClick={tap.onClick}
        onKeyDown={(e) => {
          if (!tap.onKeyDown(e)) onKey(e, card);
        }}
        className={cn(
          "flex min-h-12 min-w-0 flex-1 select-none items-start gap-3 rounded-lg py-3 pr-3 text-left [-webkit-touch-callout:none] active:bg-muted/60 focus-visible:outline-none md:min-h-9 md:py-2",
          draggable && "cursor-grab",
        )}
      >
        {/* The facts sit right under the title. A phone keeps the date at
            the right edge; a wider screen has it first on that line, then
            the labels as pills. */}
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span
            className={cn(
              "line-clamp-2 min-w-0 break-words text-[15px] leading-snug md:text-[13px] md:font-medium",
              card.status === "done" && "text-muted-foreground",
            )}
          >
            {card.title}
          </span>
          {(facts || card.labels.length > 0 || when) && (
            <span className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1 empty:hidden" aria-hidden>
              {when && <span className={cn("hidden text-xs tabular-nums md:inline", whenTone)}>{when}</span>}
              {card.labels.slice(0, 3).map((l) => (
                <Fragment key={l.id}>
                  <span className="inline-flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground md:hidden">
                    <LabelDot label={l} className="h-2 w-2" />
                    <span className="truncate">{l.name}</span>
                  </span>
                  <LabelPill label={l} outlined className="hidden md:inline-flex" />
                </Fragment>
              ))}
              {card.labels.length > 3 && <span className="font-mono text-[11px] text-muted-foreground">+{card.labels.length - 3}</span>}
              <BlockedChip card={card} />
              {subtasks && <SubtasksChip card={card} />}
              {parent && <ParentChip title={parent} />}
              {carried > 0 && <CarriedChip times={carried} />}
              {card.column_gone && (
                <MetaChip icon={null} tone="danger">
                  Column gone
                </MetaChip>
              )}
            </span>
          )}
        </span>
        {when && (
          <span aria-hidden className={cn("max-w-[45%] shrink-0 pt-0.5 text-right text-xs tabular-nums md:hidden", whenTone)}>
            {when}
          </span>
        )}
      </button>
    </li>
  );
}
