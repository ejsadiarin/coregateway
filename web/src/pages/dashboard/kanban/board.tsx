import { Fragment, useEffect, useRef, useState } from "react";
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
import { Link, useParams, useSearchParams } from "react-router-dom";
import { columnOption, newCardColumn, statusLabel } from "@/lib/kanban-columns";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useOutbox } from "@/contexts/outbox-context";
import { primary } from "@/lib/outbox";
import { OutboxCount } from "@/pages/dashboard/feed/outbox-list";
import { copyText } from "@/lib/feed";
import { useKanbanQueue } from "./use-kanban-queue";
import { BacklogDialog, WeekBar } from "./weekly";
import { DueStrip } from "./week-flags";
import { ReviewDialog, WeekGoal } from "./week-review";
import { carriedOver, dueThisWeek, isPastWeek, mondayOf, weekLabel, weekOptions } from "@/lib/weeks";
import {
  withQueuedArchived,
  withQueuedBacklog,
  withQueuedBoard,
  withQueuedLabels,
  type KanbanShows,
} from "./kanban-outbox";
import { withQueuedReminders } from "./reminders-outbox";
import { useRemindersQueue } from "./use-reminders-queue";
import ReactMarkdown from "react-markdown";
import { Archive, ArrowLeft, CalendarDays, MoreHorizontal, Plus, Tag, Trash2 } from "lucide-react";
import {
  fetchKanbanBacklog,
  fetchKanbanBoard,
  fetchKanbanArchivedCards,
  fetchKanbanReminders,
  fetchKanbanLabels,
  KanbanBoardNotFoundError,
  kanbanErrorText,
} from "@/lib/kanban";
import type {
  KanbanBoard,
  KanbanCadence,
  KanbanCard,
  KanbanCardEdit,
  KanbanColumn,
  KanbanColumnEdit,
  KanbanDue,
  KanbanLabel,
  KanbanReminder,
  KanbanStatus,
} from "@/types/kanban";
import {
  describeSchedule,
  formatDue,
  isOverdue,
  reminderStatus,
  toInputValue,
} from "@/lib/kanban-schedule";
import { ReminderForm } from "@/pages/dashboard/kanban/reminders";
import { dropIndex, moveCard } from "@/pages/dashboard/kanban/drop";
import { cn } from "@/lib/utils";
import { markdownProseClass } from "@/lib/markdown";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EnterItem } from "@/components/ui/enter-item";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { usePageTitle } from "@/components/layout/page-title";
import { useUserTimezone } from "@/hooks/use-user-timezone";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

const statuses = Object.keys(statusLabel) as KanbanStatus[];

// errorText is what to tell the owner about a failed request: coreban's own
// explanation when it refused one (such as removing a board's last Done
// column), else the error's message.
const errorText = kanbanErrorText;

const statusDot: Record<KanbanStatus, string> = {
  todo: "bg-muted-foreground",
  in_progress: "bg-primary",
  done: "bg-[var(--chart-2)]",
};

type Move = { cardId: string; columnId: string; index: number };

// DueLabel is how a card shows its due on the board.
type DueLabel = { text: string; overdue: boolean };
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

export default function KanbanBoardPage() {
  const { boardId = "" } = useParams();
  const queryClient = useQueryClient();
  const [actionError, setActionError] = useState("");
  // ?card=<id> opens that card's editor, as a Feed note links to it.
  // ?week=<Monday> shows that week of a weekly board; none, the current one.
  const [searchParams, setSearchParams] = useSearchParams();
  const weekParam = searchParams.get("week") ?? undefined;
  const boardKey = weekParam ? ["kanban", "board", boardId, "week", weekParam] : ["kanban", "board", boardId];
  const [editingId, setEditingId] = useState<string | null>(() => searchParams.get("card"));
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<DropTarget | null>(null);
  // The column dialog: adding one ("new"), editing one, or closed.
  const [columnDialog, setColumnDialog] = useState<KanbanColumn | "new" | null>(null);
  const [archivedOpen, setArchivedOpen] = useState(false);
  const [labelsOpen, setLabelsOpen] = useState(false);
  const [backlogOpen, setBacklogOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  // The new-card dialog: open with the column it starts in, if one was picked.
  const [newCard, setNewCard] = useState<{ columnId?: string } | null>(null);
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

  const boardQuery = useQuery({
    queryKey: boardKey,
    queryFn: () => fetchKanbanBoard(boardId, weekParam),
    retry: (count, err) => !(err instanceof KanbanBoardNotFoundError) && count < 3,
  });
  const outbox = useOutbox();
  // The board as coreban has it with every queued write replayed on top, so
  // a board made offline opens with its columns and cards at once
  // (coregateway#97).
  const board = withQueuedBoard(boardQuery.data, outbox.items, boardId);
  const columns = board?.columns ?? [];
  const queue = useKanbanQueue(boardId, columns);
  usePageTitle(board?.name);
  const timezoneQuery = useUserTimezone();
  const labelsKey = ["kanban", "board", boardId, "labels"];
  const labelsQuery = useQuery({ queryKey: labelsKey, queryFn: () => fetchKanbanLabels(boardId) });
  const boardLabels = withQueuedLabels(labelsQuery.data, outbox.items, boardId) ?? [];

  // A weekly board shows one week at a time (coreban ADR-0008). Past weeks
  // are a record: nothing is planned into or out of them.
  const weekly = board?.cadence === "weekly";
  // The device's zone stands in until the owner's (the gateway's) loads.
  const tz = timezoneQuery.data?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  const currentWeek = mondayOf(new Date(), tz);
  // A board switched to weekly offline shows this week until coreban says.
  const shownWeek = weekly ? (board?.week ?? weekParam ?? currentWeek) : undefined;
  const pastWeek = isPastWeek(shownWeek, currentWeek);
  const showWeek = (week: string) =>
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (week === currentWeek) next.delete("week");
        else next.set("week", week);
        return next;
      },
      { replace: true },
    );
  const backlogQuery = useQuery({
    queryKey: ["kanban", "board", boardId, "backlog"],
    queryFn: () => fetchKanbanBacklog(boardId),
    // coreban lists a Backlog once the board is weekly there, not while a
    // switch waits in the queue.
    enabled: boardQuery.data?.cadence === "weekly",
  });
  const backlog = weekly ? withQueuedBacklog(backlogQuery.data, outbox.items, boardId) : undefined;
  const cadenceMutation = useMutation({
    mutationFn: (to: KanbanCadence) => queue.setCadence(to),
    onMutate: (to) => {
      setActionError("");
      if (to === "continuous" && weekParam) showWeek(currentWeek);
    },
    onError: (err) => setActionError(errorText(err, "Couldn't change how this board runs")),
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["kanban", "board", boardId] });
      queryClient.invalidateQueries({ queryKey: ["kanban", "boards"] });
    },
  });
  const queued = primary(outbox.items).filter(
    (i) => (i.shows as KanbanShows | undefined)?.board_id === boardId,
  );
  // A label change shows on the board's cards as well as in the label list.
  const refreshLabels = () => queryClient.invalidateQueries({ queryKey: boardKey });
  const fail = (fallback: string) => (err: unknown) => setActionError(errorText(err, fallback));

  // A completed card's due is never overdue: the work is finished.
  const year = new Date().getFullYear();
  const dueLabel = (card: KanbanCard): DueLabel | null => {
    if (!card.due) return null;
    const tz = timezoneQuery.data?.timezone;
    return {
      text: `Due ${formatDue(card.due, year)}`,
      overdue: card.status !== "done" && tz !== undefined && isOverdue(card.due, new Date(), tz),
    };
  };
  // A card's moves, archiving, and deletion change its reminders too (paused
  // or gone), so reminder lists refresh with the board.
  // Every week of the board and its Backlog read again: a write can move a
  // card between them.
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["kanban", "board", boardId] });
    queryClient.invalidateQueries({ queryKey: ["kanban", "reminders"] });
  };

  // A queued move shows through the replay; without the queue, it applies
  // to the cached board at once and rolls back if coreban refuses.
  const moveMutation = useMutation({
    mutationFn: ({ cardId, columnId, index }: Move) => queue.moveCard(cardId, columnId, index),
    onMutate: async ({ cardId, columnId, index }) => {
      if (queue.enabled) return {};
      await queryClient.cancelQueries({ queryKey: boardKey });
      const prev = queryClient.getQueryData<KanbanBoard>(boardKey);
      if (prev?.columns) {
        queryClient.setQueryData<KanbanBoard>(boardKey, {
          ...prev,
          columns: moveCard(prev.columns, cardId, columnId, index),
        });
      }
      return { prev };
    },
    onError: (err, _move, ctx) => {
      if (!queue.enabled && ctx?.prev) queryClient.setQueryData(boardKey, ctx.prev);
      fail("Couldn't move this card")(err);
    },
    onSettled: refresh,
  });

  // Column moves and deletes from a column's menu; refusals show above the board.
  const columnMutation = useMutation({
    mutationFn: async (
      op: { kind: "move"; column: KanbanColumn; index: number } | { kind: "delete"; column: KanbanColumn },
    ) => {
      if (op.kind === "move") await queue.moveColumn(op.column.id, op.index);
      else await queue.deleteColumn(op.column.id);
    },
    onMutate: () => setActionError(""),
    onError: fail("Couldn't change this column"),
    onSettled: refresh,
  });

  // requestMove skips drops that leave the card where it already is.
  const requestMove = (move: Move) => {
    if (moveCard(columns, move.cardId, move.columnId, move.index) === columns) return;
    if (pastWeek) {
      // Reopening a card there would plan it out of its week.
      setActionError("A past week is a record: its cards stay as they were.");
      return;
    }
    setActionError("");
    moveMutation.mutate(move);
  };

  const editing =
    columns.flatMap((c) => c.cards ?? []).find((k) => k.id === editingId) ??
    backlog?.find((k) => k.id === editingId) ??
    null;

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
    requestMove({ cardId: card.id, columnId: columns[target.col].id, index: target.index });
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
    setActionError("");
    setDraggingId(String(e.active.id));
  };

  const handleDragMove = (e: DragMoveEvent) => {
    const next = dropTargetOf(e);
    setDropTarget((t) => (t?.columnId === next?.columnId && t?.index === next?.index ? t : next));
  };

  const handleDragEnd = (e: DragEndEvent) => {
    const target = dropTargetOf(e);
    if (target) requestMove({ cardId: String(e.active.id), ...target });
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

  if (boardQuery.error instanceof KanbanBoardNotFoundError && !board) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-6 md:px-6">
        <p className="text-sm text-muted-foreground">{boardQuery.error.message}.</p>
        <Button asChild variant="outline" className="mt-3 min-h-11">
          <Link to="/dashboard/kanban">Back to boards</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col py-6">
      <div className="px-4 md:px-6">
        <Link
          to="/dashboard/kanban"
          className="inline-flex min-h-11 items-center gap-1 font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3 w-3" aria-hidden />
          Kanban / Boards
        </Link>
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <h1 className="min-w-0 break-words text-2xl font-semibold leading-none tracking-tighter md:text-4xl">
            {board?.name ?? <span className="inline-block h-8 w-48 animate-pulse rounded bg-muted" />}
          </h1>
          <div className="flex flex-wrap gap-1">
            <Button
              variant={weekly ? "secondary" : "ghost"}
              className="min-h-11"
              aria-pressed={weekly}
              disabled={!board || cadenceMutation.isPending}
              title={weekly ? "Weekly: one week at a time, the rest in the Backlog" : "Run this board week by week"}
              onClick={() => cadenceMutation.mutate(weekly ? "continuous" : "weekly")}
            >
              <CalendarDays className="h-4 w-4" aria-hidden />
              Weekly
            </Button>
            <Button variant="ghost" className="min-h-11" onClick={() => setLabelsOpen(true)}>
              <Tag className="h-4 w-4" aria-hidden />
              Labels
            </Button>
            <Button variant="ghost" className="min-h-11" onClick={() => setArchivedOpen(true)}>
              <Archive className="h-4 w-4" aria-hidden />
              Archived
            </Button>
          </div>
        </div>
        <p className="mt-2 max-w-[65ch] text-sm leading-relaxed text-muted-foreground">
          Drag cards to change status or priority; on touch, press and hold first.
          <span className="hidden md:inline"> With a card focused, Alt + arrow keys move it.</span>
        </p>
        {weekly && shownWeek && (
          <WeekBar
            week={shownWeek}
            current={currentWeek}
            backlogCount={backlog?.length}
            onWeek={showWeek}
            onBacklog={() => setBacklogOpen(true)}
            onReview={() => setReviewOpen(true)}
          />
        )}
        {weekly && shownWeek && (
          <WeekGoal key={shownWeek} boardId={boardId} columns={columns} week={shownWeek} onSaved={refresh} />
        )}
        {/* Dues are read in the owner's timezone, so the strip waits for it. */}
        {weekly && shownWeek && !pastWeek && backlog && timezoneQuery.data && (
          <DueStrip
            boardId={boardId}
            columns={columns}
            cards={dueThisWeek(backlog, shownWeek, tz)}
            week={shownWeek}
            onChanged={refresh}
          />
        )}
        {columns.length > 0 && !pastWeek && (
          <Button
            className="mt-4 min-h-11"
            onClick={() => {
              setActionError("");
              setNewCard({});
            }}
          >
            <Plus className="h-4 w-4" aria-hidden />
            New card
          </Button>
        )}
        <OutboxCount
          items={queued}
          actions={{
            retry: (item) => void outbox.retry(item.key),
            discard: (item) => void outbox.discard(item.key),
            copy: (item) => {
              const shows = item.shows as KanbanShows | undefined;
              if (shows?.card) {
                void copyText(
                  [shows.card.title, shows.card.description].filter(Boolean).join("\n\n"),
                );
              } else if (shows?.column) void copyText(shows.column.name);
              else if (shows?.label) void copyText(shows.label.name);
            },
          }}
        />
        {actionError && <p className="mt-3 text-sm text-destructive">{actionError}</p>}
      </div>

      {boardQuery.error && !(boardQuery.error instanceof KanbanBoardNotFoundError) && !board && (
        <div className="mt-6 px-4 md:px-6">
          <p className="text-sm text-destructive">Couldn't load this board.</p>
          <Button variant="outline" className="mt-2 min-h-11" onClick={() => boardQuery.refetch()}>
            Retry
          </Button>
        </div>
      )}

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
        <div className="mt-6 flex min-h-0 flex-1 snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-4 md:snap-none md:px-6">
          {boardQuery.isLoading &&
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
              onOpenCard={setEditingId}
              onCardKey={handleCardKey}
              dueLabel={dueLabel}
              onAddCard={
                pastWeek
                  ? undefined
                  : () => {
                      setActionError("");
                      setNewCard({ columnId: column.id });
                    }
              }
              menu={
                <ColumnMenu
                  column={column}
                  index={i}
                  count={columns.length}
                  onEdit={() => {
                    setActionError("");
                    setColumnDialog(column);
                  }}
                  onMove={(index) => columnMutation.mutate({ kind: "move", column, index })}
                  onDelete={() => columnMutation.mutate({ kind: "delete", column })}
                />
              }
            />
          ))}
          {columns.length > 0 && (
            <Button
              variant="outline"
              className="min-h-11 shrink-0 snap-start self-start border-dashed"
              onClick={() => {
                setActionError("");
                setColumnDialog("new");
              }}
            >
              <Plus className="h-4 w-4" aria-hidden />
              Add column
            </Button>
          )}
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

      <LabelsDialog
        boardId={boardId}
        columns={columns}
        open={labelsOpen}
        labels={boardLabels}
        onClose={() => setLabelsOpen(false)}
        onChanged={refreshLabels}
      />

      <ArchivedDialog
        boardId={boardId}
        open={archivedOpen}
        columns={columns}
        onClose={() => setArchivedOpen(false)}
        onChanged={refresh}
      />

      <ColumnDialog
        key={`column-${columnDialog === "new" ? "new" : (columnDialog?.id ?? "none")}`}
        boardId={boardId}
        columns={columns}
        column={columnDialog}
        onClose={() => setColumnDialog(null)}
        onSaved={refresh}
      />

      {weekly && shownWeek && (
        <ReviewDialog
          boardId={boardId}
          columns={columns}
          week={shownWeek}
          current={currentWeek}
          open={reviewOpen}
          onClose={() => setReviewOpen(false)}
          onSaved={refresh}
        />
      )}

      {weekly && shownWeek && (
        <BacklogDialog
          boardId={boardId}
          columns={columns}
          cards={backlog}
          week={pastWeek ? currentWeek : shownWeek}
          open={backlogOpen}
          onClose={() => setBacklogOpen(false)}
          onOpenCard={(id) => {
            setBacklogOpen(false);
            setEditingId(id);
          }}
          onChanged={refresh}
        />
      )}

      <NewCardDialog
        boardId={boardId}
        week={weekly ? shownWeek : undefined}
        state={newCard}
        columns={columns}
        onClose={() => setNewCard(null)}
        onCreated={async (card, details) => {
          setNewCard(null);
          refresh();
          if (details) {
            // A queued card is already in the replay; an online one waits for
            // the board to read it back.
            if (!outbox.enabled) await queryClient.refetchQueries({ queryKey: boardKey });
            setEditingId(card.id);
          }
        }}
      />

      <CardEditor
        key={`card-${editing?.id ?? "none"}`}
        boardId={boardId}
        card={editing}
        columns={columns}
        labels={boardLabels}
        currentWeek={weekly ? currentWeek : undefined}
        onClose={() => {
          setEditingId(null);
          if (searchParams.has("card"))
            setSearchParams(
              (prev) => {
                const next = new URLSearchParams(prev);
                next.delete("card");
                return next;
              },
              { replace: true },
            );
        }}
        onSaved={refresh}
        onMove={(columnId) => editing && requestMove({ cardId: editing.id, columnId, index: Number.MAX_SAFE_INTEGER })}
      />
    </div>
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
  menu: React.ReactNode;
}) {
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
        <h2 className="flex-1 truncate text-sm font-semibold">{column.name}</h2>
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

// NewCardDialog is the board's one create action: a title and the column the
// card starts in (the one whose + opened it, else the first Todo column).
// "Add more details" creates the card and hands it on to the card editor.
function NewCardDialog({
  boardId,
  week,
  state,
  columns,
  onClose,
  onCreated,
}: {
  boardId: string;
  // On a weekly board, the week shown: a new card is planned into it.
  week?: string;
  state: { columnId?: string } | null;
  columns: KanbanColumn[];
  onClose: () => void;
  onCreated: (card: KanbanCard, details: boolean) => void;
}) {
  return (
    <Dialog open={state !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>New card</DialogTitle>
          <DialogDescription>Add a description, due date, or labels now or later.</DialogDescription>
        </DialogHeader>
        {state && (
          <NewCardForm
            boardId={boardId}
            week={week}
            columns={columns}
            initialColumnId={state.columnId}
            onCancel={onClose}
            onCreated={onCreated}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function NewCardForm({
  boardId,
  week,
  columns,
  initialColumnId,
  onCancel,
  onCreated,
}: {
  boardId: string;
  week?: string;
  columns: KanbanColumn[];
  initialColumnId?: string;
  onCancel: () => void;
  onCreated: (card: KanbanCard, details: boolean) => void;
}) {
  const [title, setTitle] = useState("");
  const [chosenColumnId, setColumnId] = useState(initialColumnId ?? "");
  const [missingTitle, setMissingTitle] = useState(false);
  const columnId = newCardColumn(columns, chosenColumnId);
  const queue = useKanbanQueue(boardId, columns);
  const mutation = useMutation({
    mutationFn: ({ title }: { title: string; details: boolean }) => queue.createCard(columnId, title, undefined, week),
    onSuccess: (card, { details }) => onCreated(card, details),
  });

  const create = (details: boolean) => {
    const t = title.trim();
    if (mutation.isPending) return;
    setMissingTitle(!t);
    if (t) mutation.mutate({ title: t, details });
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        create(false);
      }}
      className="grid gap-4"
    >
      <div className="grid gap-2">
        <Label htmlFor="kanban-new-card">Title</Label>
        <Input
          id="kanban-new-card"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          aria-invalid={missingTitle || undefined}
          className="min-h-11"
          autoFocus
        />
        {missingTitle && <p className="text-sm text-destructive">Give the card a title first.</p>}
      </div>
      <div className="grid gap-2">
        <Label htmlFor="kanban-new-card-column">Column</Label>
        <Select value={columnId} onValueChange={setColumnId}>
          <SelectTrigger id="kanban-new-card-column" className="min-h-11">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {columns.map((c) => (
              <SelectItem key={c.id} value={c.id}>
                {columnOption(c)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {mutation.error && <p className="text-sm text-destructive">{errorText(mutation.error, "Couldn't create this card")}</p>}
      <DialogFooter className="gap-2">
        <Button type="button" variant="ghost" className="min-h-11" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="button" variant="outline" className="min-h-11" disabled={mutation.isPending} onClick={() => create(true)}>
          Add more details
        </Button>
        <Button type="submit" className="min-h-11" disabled={mutation.isPending}>
          <Plus className="h-4 w-4" aria-hidden />
          Create
        </Button>
      </DialogFooter>
    </form>
  );
}

function CardEditor({
  boardId,
  card,
  columns,
  labels,
  currentWeek,
  onClose,
  onSaved,
  onMove,
}: {
  boardId: string;
  card: KanbanCard | null;
  columns: KanbanColumn[];
  labels: KanbanLabel[];
  // On a weekly board, the owner's this week: the card can be planned.
  currentWeek?: string;
  onClose: () => void;
  onSaved: () => void;
  onMove: (columnId: string) => void;
}) {
  const initialPlan = card?.week === null ? "backlog" : (card?.week ?? "");
  const [plan, setPlan] = useState(initialPlan);
  // A card in a past week stays in its record.
  const planLocked = isPastWeek(card?.week, currentWeek);
  const [title, setTitle] = useState(card?.title ?? "");
  const [description, setDescription] = useState(card?.description ?? "");
  const initialDue = dueFields(card?.due ?? null);
  const [dueKind, setDueKind] = useState(initialDue.kind);
  const [dueValue, setDueValue] = useState(initialDue.value);
  const [dueError, setDueError] = useState("");
  const [error, setError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);

  const queue = useKanbanQueue(boardId, columns);
  const done = () => {
    onSaved();
    onClose();
  };
  const saveMutation = useMutation({
    mutationFn: (edit: KanbanCardEdit) => queue.editCard(card!, edit),
    onSuccess: done,
    onError: (err) => setError(errorText(err, "Couldn't save this card")),
  });
  // Labels apply at once, apart from Save.
  const labelMutation = useMutation({
    mutationFn: ({ label, on }: { label: KanbanLabel; on: boolean }) => queue.setCardLabel(card!, label, on),
    onMutate: () => setError(""),
    onSuccess: onSaved,
    onError: (err) => setError(errorText(err, "Couldn't change this card's labels")),
  });
  const applied = new Set(card?.labels.map((l) => l.id));

  const deleteMutation = useMutation({
    mutationFn: () => queue.deleteCard(card!.id),
    onSuccess: done,
    onError: (err) => {
      setConfirmDelete(false);
      setError(errorText(err, "Couldn't delete this card"));
    },
  });

  // pendingEdit is what the form changed, or null (with the problem shown)
  // when it can't be saved as it stands.
  const pendingEdit = (): KanbanCardEdit | null => {
    if (!card) return null;
    const t = title.trim();
    setError(t ? "" : "A card needs a title.");
    setDueError(
      dueKind === "none" || dueValue
        ? ""
        : dueKind === "date"
          ? "Pick a day, or choose No due."
          : "Pick a day and time, or choose No due.",
    );
    if (!t || (dueKind !== "none" && !dueValue)) return null;
    const edit: KanbanCardEdit = {};
    if (t !== card.title) edit.title = t;
    if (description !== card.description) edit.description = description;
    if (dueKind !== initialDue.kind || dueValue !== initialDue.value) {
      edit.due = dueKind === "none" ? null : dueKind === "date" ? { date: dueValue } : { at: dueValue };
    }
    if (currentWeek && plan !== initialPlan) edit.week = plan === "backlog" ? null : plan;
    return edit;
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (saveMutation.isPending) return;
    const edit = pendingEdit();
    if (!edit) return;
    if (Object.keys(edit).length === 0) {
      onClose();
      return;
    }
    saveMutation.mutate(edit);
  };

  // Archiving keeps any edits made in the form.
  const handleArchive = () => {
    if (saveMutation.isPending) return;
    const edit = pendingEdit();
    if (edit) saveMutation.mutate({ ...edit, archived: true });
  };

  return (
    <Dialog open={card !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <form id="kanban-card-form" onSubmit={handleSave} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>Edit card</DialogTitle>
            <DialogDescription>Status: {card ? statusLabel[card.status] : ""}, from its column.</DialogDescription>
          </DialogHeader>

          <div className="grid gap-2">
            <Label htmlFor="kanban-card-title">Title</Label>
            <Input
              id="kanban-card-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="min-h-11"
            />
          </div>

          <div className="grid gap-2">
            <Label htmlFor="kanban-card-column">Column</Label>
            <Select value={card?.column_id} onValueChange={onMove}>
              <SelectTrigger id="kanban-card-column" className="min-h-11">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {columns.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {columnOption(c)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {currentWeek && card && card.week !== undefined && (
            <div className="grid gap-2">
              <Label htmlFor="kanban-card-week">Week</Label>
              <Select value={plan} onValueChange={setPlan} disabled={planLocked}>
                <SelectTrigger id="kanban-card-week" className="min-h-11">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {planLocked && card.week && <SelectItem value={card.week}>{weekLabel(card.week)}</SelectItem>}
                  {weekOptions(currentWeek, card.week).map((o) => (
                    <SelectItem key={o.value} value={o.value}>
                      {o.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {planLocked && (
                <p className="text-xs text-muted-foreground">This card is in a past week, which stays as it was.</p>
              )}
            </div>
          )}

          <fieldset className="grid gap-2">
            <legend className="mb-2 text-sm font-medium">Labels</legend>
            {labels.length === 0 ? (
              <p className="text-xs leading-relaxed text-muted-foreground">
                This board has no labels yet. Add them from Labels at the top of the board.
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {labels.map((l) => {
                  const on = applied.has(l.id);
                  return (
                    <Button
                      key={l.id}
                      type="button"
                      variant={on ? "secondary" : "outline"}
                      aria-pressed={on}
                      className="min-h-11 font-mono text-xs"
                      disabled={labelMutation.isPending}
                      onClick={() => labelMutation.mutate({ label: l, on: !on })}
                    >
                      {l.name}
                    </Button>
                  );
                })}
              </div>
            )}
          </fieldset>

          <div className="grid gap-2">
            <Label htmlFor="kanban-card-due-kind">Due</Label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Select
                value={dueKind}
                onValueChange={(v) => {
                  const kind = v as DueKind;
                  // Keep the day already picked; a new time starts at 09:00.
                  const day = dueValue.slice(0, 10);
                  setDueValue(
                    kind === "date" ? day : kind === "at" && day ? `${day}T${dueValue.slice(11, 16) || "09:00"}` : "",
                  );
                  setDueKind(kind);
                  setDueError("");
                }}
              >
                <SelectTrigger id="kanban-card-due-kind" className="min-h-11 sm:w-44">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">No due</SelectItem>
                  <SelectItem value="date">Date</SelectItem>
                  <SelectItem value="at">Date and time</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {dueKind !== "none" && (
              <div className="grid gap-2">
                <Label htmlFor="kanban-card-due-value" className="text-xs text-muted-foreground">
                  {dueKind === "date" ? "Day" : "Day and time, in your timezone"}
                </Label>
                <Input
                  id="kanban-card-due-value"
                  type={dueKind === "date" ? "date" : "datetime-local"}
                  value={dueValue}
                  onChange={(e) => setDueValue(e.target.value)}
                  aria-invalid={dueError ? true : undefined}
                  className="min-h-11 font-mono tabular-nums sm:max-w-64"
                />
              </div>
            )}
            {dueError && <p className="text-sm text-destructive">{dueError}</p>}
          </div>

          <Tabs defaultValue="write" className="grid gap-2">
            <div className="flex items-center justify-between">
              <Label htmlFor="kanban-card-description">Description</Label>
              <TabsList>
                <TabsTrigger value="write">Write</TabsTrigger>
                <TabsTrigger value="preview">Preview</TabsTrigger>
              </TabsList>
            </div>
            <TabsContent value="write" className="mt-0">
              <Textarea
                id="kanban-card-description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Markdown: notes, links, `commands`…"
                spellCheck={false}
                className="min-h-48 font-mono text-xs leading-relaxed"
              />
            </TabsContent>
            <TabsContent value="preview" className="mt-0">
              <div className={cn("min-h-48 rounded-md border border-border p-3", markdownProseClass)}>
                {description.trim() === "" ? (
                  <p className="text-xs text-muted-foreground">Nothing to preview yet.</p>
                ) : (
                  <ReactMarkdown>{description}</ReactMarkdown>
                )}
              </div>
            </TabsContent>
          </Tabs>

          {error && <p className="text-sm text-destructive">{error}</p>}
        </form>

        {card && <CardReminders card={card} />}

        <DialogFooter className="gap-2 sm:justify-between">
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              disabled={saveMutation.isPending}
              onClick={handleArchive}
            >
              Archive
            </Button>
            <Button
              type="button"
              variant="ghost"
              className="min-h-11 text-destructive hover:text-destructive"
              onClick={() => setConfirmDelete(true)}
            >
              Delete
            </Button>
          </div>
          <div className="flex gap-2">
            <Button type="button" variant="ghost" className="min-h-11" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" form="kanban-card-form" className="min-h-11" disabled={saveMutation.isPending}>
              Save
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
      <ConfirmDeleteCard
        card={confirmDelete ? card : null}
        pending={deleteMutation.isPending}
        onCancel={() => setConfirmDelete(false)}
        onConfirm={() => deleteMutation.mutate()}
      />
    </Dialog>
  );
}

type DueKind = "none" | "date" | "at";

// dueFields splits a due into the editor's kind and input value.
function dueFields(due: KanbanDue | null): { kind: DueKind; value: string } {
  if (!due) return { kind: "none", value: "" };
  return "at" in due ? { kind: "at", value: toInputValue(due.at) } : { kind: "date", value: due.date };
}

function ConfirmDeleteCard({
  card,
  pending,
  onCancel,
  onConfirm,
}: {
  card: KanbanCard | null;
  pending: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <AlertDialog open={card !== null} onOpenChange={(open) => !open && onCancel()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete this card?</AlertDialogTitle>
          <AlertDialogDescription>
            "{card?.title}" is removed for good. To hide it but keep it, archive it instead.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="min-h-11">Cancel</AlertDialogCancel>
          <AlertDialogAction
            className="min-h-11"
            disabled={pending}
            onClick={(e) => {
              e.preventDefault();
              onConfirm();
            }}
          >
            Delete
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

// ArchivedDialog lists the board's archived cards to restore or delete.
function ArchivedDialog({
  boardId,
  open,
  columns,
  onClose,
  onChanged,
}: {
  boardId: string;
  open: boolean;
  columns: KanbanColumn[];
  onClose: () => void;
  onChanged: () => void;
}) {
  const queryClient = useQueryClient();
  const outbox = useOutbox();
  const queue = useKanbanQueue(boardId, columns);
  const archivedKey = ["kanban", "board", boardId, "archived"];
  const [deleting, setDeleting] = useState<KanbanCard | null>(null);
  const [error, setError] = useState("");
  const archivedQuery = useQuery({
    queryKey: archivedKey,
    queryFn: () => fetchKanbanArchivedCards(boardId),
    enabled: open,
  });
  const cards = withQueuedArchived(archivedQuery.data, outbox.items, boardId);
  const changed = () => {
    queryClient.invalidateQueries({ queryKey: archivedKey });
    onChanged();
  };
  const restoreMutation = useMutation({
    mutationFn: (card: KanbanCard) => queue.editCard(card, { archived: false }),
    onMutate: () => setError(""),
    onSuccess: changed,
    onError: (err) => setError(errorText(err, "Couldn't restore this card")),
  });
  const deleteMutation = useMutation({
    mutationFn: (id: string) => queue.deleteCard(id),
    onMutate: () => setError(""),
    onSuccess: changed,
    onError: (err) => setError(errorText(err, "Couldn't delete this card")),
    onSettled: () => setDeleting(null),
  });
  const columnName = (id: string) => columns.find((c) => c.id === id)?.name ?? "";

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Archived cards</DialogTitle>
          <DialogDescription>
            Hidden from the board but kept. Restoring puts a card at the bottom of its column.
          </DialogDescription>
        </DialogHeader>
        {archivedQuery.isLoading && <div className="h-14 animate-pulse rounded bg-muted" aria-busy="true" />}
        {archivedQuery.error && !cards && <p className="text-sm text-destructive">Couldn't load archived cards.</p>}
        {cards && cards.length === 0 && (
          <p className="text-sm leading-relaxed text-muted-foreground">
            Nothing archived. Archive a card from its editor.
          </p>
        )}
        {cards && cards.length > 0 && (
          <ul className="divide-y divide-border border-y border-border">
            {cards.map((k) => (
              <li key={k.id} className="flex items-center gap-2 py-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm">{k.title}</p>
                  <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
                    {columnName(k.column_id)} · {statusLabel[k.status]}
                  </p>
                </div>
                <Button
                  variant="outline"
                  className="min-h-11"
                  disabled={restoreMutation.isPending}
                  onClick={() => restoreMutation.mutate(k)}
                >
                  Restore
                </Button>
                <Button
                  variant="ghost"
                  className="min-h-11 text-destructive hover:text-destructive"
                  onClick={() => setDeleting(k)}
                >
                  Delete
                </Button>
              </li>
            ))}
          </ul>
        )}
        {error && <p className="text-sm text-destructive">{error}</p>}
      </DialogContent>
      <ConfirmDeleteCard
        card={deleting}
        pending={deleteMutation.isPending}
        onCancel={() => setDeleting(null)}
        onConfirm={() => deleting && deleteMutation.mutate(deleting.id)}
      />
    </Dialog>
  );
}

// ColumnMenu holds a column's actions. Refusals (a column still holding
// cards, a board's last column of a status) come back from coreban.
function ColumnMenu({
  column,
  index,
  count,
  onEdit,
  onMove,
  onDelete,
}: {
  column: KanbanColumn;
  index: number;
  count: number;
  onEdit: () => void;
  onMove: (index: number) => void;
  onDelete: () => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="min-h-11 min-w-11" aria-label={`${column.name} column actions`}>
          <MoreHorizontal className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem className="min-h-11" onSelect={onEdit}>
          Edit column
        </DropdownMenuItem>
        <DropdownMenuItem className="min-h-11" disabled={index === 0} onSelect={() => onMove(index - 1)}>
          Move left
        </DropdownMenuItem>
        <DropdownMenuItem className="min-h-11" disabled={index === count - 1} onSelect={() => onMove(index + 1)}>
          Move right
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem className="min-h-11 text-destructive focus:text-destructive" onSelect={onDelete}>
          Delete column
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// ColumnDialog adds a column ("new") or renames one and changes its status.
function ColumnDialog({
  boardId,
  columns,
  column,
  onClose,
  onSaved,
}: {
  boardId: string;
  columns: KanbanColumn[];
  column: KanbanColumn | "new" | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const existing = column === "new" ? null : column;
  const queue = useKanbanQueue(boardId, columns);
  const [name, setName] = useState(existing?.name ?? "");
  const [status, setStatus] = useState<KanbanStatus>(existing?.status ?? "in_progress");
  const [nameError, setNameError] = useState("");
  const [error, setError] = useState("");

  const saveMutation = useMutation({
    mutationFn: (edit: KanbanColumnEdit) =>
      existing
        ? queue.editColumn(existing, edit)
        : queue.addColumn({ name: edit.name!, status: edit.status! }),
    onSuccess: () => {
      onSaved();
      onClose();
    },
    onError: (err) => setError(errorText(err, "Couldn't save this column")),
  });

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (saveMutation.isPending) return;
    const n = name.trim();
    setNameError(n ? "" : "A column needs a name.");
    if (!n) return;
    // Adding sends both; editing sends only what changed.
    const edit: KanbanColumnEdit = {};
    if (n !== existing?.name) edit.name = n;
    if (status !== existing?.status) edit.status = status;
    if (Object.keys(edit).length === 0) {
      onClose();
      return;
    }
    setError("");
    saveMutation.mutate(edit);
  };

  return (
    <Dialog open={column !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={handleSave} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>{existing ? "Edit column" : "Add column"}</DialogTitle>
            <DialogDescription>
              A column's status is its cards' status. Every board keeps at least one Todo, In progress, and Done column.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-2">
            <Label htmlFor="kanban-column-name">Name</Label>
            <Input
              id="kanban-column-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              aria-invalid={nameError ? true : undefined}
              className="min-h-11"
            />
            {nameError && <p className="text-sm text-destructive">{nameError}</p>}
          </div>
          <div className="grid gap-2">
            <Label htmlFor="kanban-column-status">Status</Label>
            <Select value={status} onValueChange={(v) => setStatus(v as KanbanStatus)}>
              <SelectTrigger id="kanban-column-status" className="min-h-11">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {statuses.map((st) => (
                  <SelectItem key={st} value={st}>
                    {statusLabel[st]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {/* coreban's refusals here are about the status: the board's last column of one. */}
            {error && <p className="text-sm text-destructive">{error}</p>}
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" className="min-h-11" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" className="min-h-11" disabled={saveMutation.isPending}>
              {existing ? "Save" : "Add"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// LabelsDialog adds, renames, and deletes the board's labels.
function LabelsDialog({
  boardId,
  columns,
  open,
  labels,
  onClose,
  onChanged,
}: {
  boardId: string;
  columns: KanbanColumn[];
  open: boolean;
  labels: KanbanLabel[];
  onClose: () => void;
  onChanged: () => void;
}) {
  const queue = useKanbanQueue(boardId, columns);
  const [newName, setNewName] = useState("");
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const [deleting, setDeleting] = useState<KanbanLabel | null>(null);
  const [error, setError] = useState("");

  const run = useMutation({
    mutationFn: async (
      op:
        | { kind: "create"; name: string }
        | { kind: "rename"; id: string; name: string }
        | { kind: "delete"; id: string },
    ) => {
      if (op.kind === "create") await queue.createLabel(op.name);
      else if (op.kind === "rename") {
        await queue.renameLabel(labels.find((l) => l.id === op.id) ?? { id: op.id, name: op.name }, op.name);
      } else await queue.deleteLabel(op.id);
    },
    onMutate: () => setError(""),
    onSuccess: (_, op) => {
      if (op.kind === "create") setNewName("");
      if (op.kind === "rename") setRenaming(null);
      onChanged();
    },
    onError: (err) => setError(errorText(err, "Couldn't change this board's labels")),
    onSettled: () => setDeleting(null),
  });

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const name = newName.trim();
    if (!name || run.isPending) return;
    run.mutate({ kind: "create", name });
  };

  const saveRename = () => {
    const name = renaming?.name.trim();
    if (!renaming || !name || run.isPending) return;
    run.mutate({ kind: "rename", id: renaming.id, name });
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Labels</DialogTitle>
          <DialogDescription>This board's labels. Apply them to cards from a card's editor.</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleCreate} className="grid gap-2">
          <Label htmlFor="kanban-new-label">New label</Label>
          <div className="flex gap-2">
            <Input
              id="kanban-new-label"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              className="min-h-11"
            />
            <Button type="submit" className="min-h-11" disabled={run.isPending || !newName.trim()}>
              Add
            </Button>
          </div>
          {error && !renaming && <p className="text-sm text-destructive">{error}</p>}
        </form>
        {labels.length > 0 && (
          <ul className="divide-y divide-border border-y border-border">
            {labels.map((l) => (
              <li key={l.id} className="flex items-center gap-2 py-1">
                {renaming?.id === l.id ? (
                  <div className="grid flex-1 gap-2 py-1">
                    <Label htmlFor="kanban-rename-label">Rename {l.name}</Label>
                    <div className="flex gap-2">
                      <Input
                        id="kanban-rename-label"
                        value={renaming.name}
                        onChange={(e) => setRenaming({ id: l.id, name: e.target.value })}
                        autoFocus
                        className="min-h-11 flex-1"
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            saveRename();
                          }
                          if (e.key === "Escape") setRenaming(null);
                        }}
                      />
                      <Button variant="outline" className="min-h-11" onClick={saveRename} disabled={run.isPending}>
                        Save
                      </Button>
                    </div>
                    {error && <p className="text-sm text-destructive">{error}</p>}
                  </div>
                ) : (
                  <>
                    <span className="flex-1 truncate font-mono text-sm">{l.name}</span>
                    <Button
                      variant="ghost"
                      className="min-h-11"
                      onClick={() => {
                        setError("");
                        setRenaming({ id: l.id, name: l.name });
                      }}
                    >
                      Rename
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="min-h-11 min-w-11 text-destructive hover:text-destructive"
                      aria-label={`Delete label ${l.name}`}
                      onClick={() => setDeleting(l)}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden />
                    </Button>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
      <AlertDialog open={deleting !== null} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this label?</AlertDialogTitle>
            <AlertDialogDescription>
              "{deleting?.name}" is removed from this board and from every card that has it.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="min-h-11">Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="min-h-11"
              disabled={run.isPending}
              onClick={(e) => {
                e.preventDefault();
                if (deleting) run.mutate({ kind: "delete", id: deleting.id });
              }}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Dialog>
  );
}

// CardReminders is the card editor's reminders section: the card's
// reminders, "remind me at due", and adding one. It sits outside the card
// form, whose Save it doesn't wait for.
function CardReminders({ card }: { card: KanbanCard }) {
  const queryClient = useQueryClient();
  const outbox = useOutbox();
  const queue = useRemindersQueue();
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState("");
  const remindersQuery = useQuery({
    queryKey: ["kanban", "reminders", "card", card.id],
    queryFn: () => fetchKanbanReminders(card.id),
  });
  const timezoneQuery = useUserTimezone();
  // Every reminders list, the reminders page's included.
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["kanban", "reminders"] });

  const atDueMutation = useMutation({
    mutationFn: () => queue.create({ message: "", schedule: { kind: "due" }, card, due: card.due }),
    onMutate: () => setError(""),
    onSuccess: refresh,
    onError: (err) => setError(errorText(err, "Couldn't add the reminder")),
  });
  const detachMutation = useMutation({
    mutationFn: (reminder: KanbanReminder) => queue.edit(reminder, { card_id: null }),
    onMutate: () => setError(""),
    onSuccess: refresh,
    onError: (err) => setError(errorText(err, "Couldn't detach the reminder")),
  });
  const year = new Date().getFullYear();
  const reminders = withQueuedReminders(remindersQuery.data, outbox.items, card.id) ?? [];

  return (
    <section aria-labelledby="kanban-card-reminders" className="grid gap-3 border-t border-border pt-4">
      <h3 id="kanban-card-reminders" className="text-sm font-medium">
        Reminders
      </h3>
      {remindersQuery.isLoading && <div className="h-11 animate-pulse rounded bg-muted" aria-busy="true" />}
      {reminders.length > 0 && (
        <ul className="divide-y divide-border border-y border-border">
          {reminders.map((r) => (
            <li key={r.id} className="flex items-center gap-2 py-2">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm">{r.message}</p>
                <p className="font-mono text-[10px] uppercase tabular-nums tracking-[0.18em] text-muted-foreground">
                  {describeSchedule(r.schedule)} · {reminderStatus(r, year).text}
                </p>
              </div>
              <Button
                variant="ghost"
                className="min-h-11"
                disabled={detachMutation.isPending}
                onClick={() => detachMutation.mutate(r)}
              >
                Detach
              </Button>
            </li>
          ))}
        </ul>
      )}
      {remindersQuery.data && reminders.length === 0 && !adding && (
        <p className="text-xs leading-relaxed text-muted-foreground">
          None yet. Reminders on a card stay quiet while it's Done or archived.
        </p>
      )}
      {error && <p className="text-sm text-destructive">{error}</p>}
      {adding ? (
        <ReminderForm
          timezone={timezoneQuery.data?.timezone}
          submitLabel="Add"
          secondary
          messageLabel="Message (the card's title if empty)"
          onCancel={() => setAdding(false)}
          onSaved={() => {
            setAdding(false);
            refresh();
          }}
          save={(message, schedule) => queue.create({ message, schedule, card })}
        />
      ) : (
        <div className="flex flex-wrap gap-2">
          {card.due && (
            <Button
              variant="outline"
              className="min-h-11"
              disabled={atDueMutation.isPending}
              onClick={() => atDueMutation.mutate()}
            >
              Due reminder
            </Button>
          )}
          <Button variant="ghost" className="min-h-11" onClick={() => setAdding(true)}>
            <Plus className="h-4 w-4" aria-hidden />
            Add reminder
          </Button>
        </div>
      )}
    </section>
  );
}
