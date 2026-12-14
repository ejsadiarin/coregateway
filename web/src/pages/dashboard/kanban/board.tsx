// Panel names a board dialog held in the URL (?panel=…).
type Panel = "backlog" | "review" | "archived" | "labels" | "templates" | "shortcuts" | "new";

import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { BoardPrototype } from "./prototype-ui/board-prototype";
import {
  Archive,
  CalendarDays,
  CalendarRange,
  Columns3,
  Keyboard,
  LayoutTemplate,
  ListFilter,
  ListTree,
  Plus,
  Rows3,
  Search,
  Star,
  Tag,
  X,
} from "lucide-react";

import { usePageTitle } from "@/components/layout/page-title";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useOutbox } from "@/contexts/outbox-context";
import { useUserTimezone } from "@/hooks/use-user-timezone";
import { copyText } from "@/lib/feed";
import {
  fetchKanbanBacklog,
  fetchKanbanBoard,
  fetchKanbanBoards,
  fetchKanbanCards,
  fetchKanbanLabels,
  KanbanBoardNotFoundError,
  kanbanErrorText as errorText,
} from "@/lib/kanban";
import { boardColumns, cardMatches, isFiltering, noFilter, type KanbanFilter } from "@/lib/kanban-filter";
import { cardDueLabel } from "@/lib/kanban-schedule";
import { dueCards } from "@/lib/due-calendar";
import { primary } from "@/lib/outbox";
import { cn } from "@/lib/utils";
import { dueThisWeek, isPastWeek, mondayOf, weekStatus } from "@/lib/weeks";
import { OutboxCount } from "@/pages/dashboard/feed/outbox-list";
import type { KanbanBoard, KanbanCadence, KanbanCard, KanbanColumn } from "@/types/kanban";
import { ArchivedDialog, ColumnDialog, ColumnMenu, LabelsDialog } from "./board-dialogs";
import { CardEditor } from "./card-editor";
import { TemplatesDialog } from "./templates";
import {
  defaultBoardHint,
  defaultBoardOf,
  progressOf,
  readDefaultBoardCalendars,
  readShowSubtasks,
  readView,
  saveShowSubtasks,
  saveView,
  type DueLabel,
  type Move,
  type View,
} from "./board-logic";
import { BoardColumns } from "./columns";
import { fullIndex, moveCard } from "./drop";
import { withQueuedBacklog, withQueuedBoard, withQueuedBoards, withQueuedLabels, type KanbanShows } from "./kanban-outbox";
import { BoardMark, Kbd, LabelDot } from "./kanban-ui";
import { BoardList } from "./list-view";
import { DueCalendar } from "./calendar";
import { NewCardDialog } from "./new-card";
import { useKanbanQueue } from "./use-kanban-queue";
import { DueStrip } from "./week-flags";
import { WeekRemindersOffer } from "./week-reminders";
import { ReviewDialog, WeekGoal } from "./week-review";
import { BacklogDialog, WeekBar } from "./weekly";
import { ShortcutsDialog } from "./shortcuts";

// typing tells whether a key press belongs to a field or an open dialog, so
// the board's single-key shortcuts leave it alone.
const typing = (e: KeyboardEvent) => {
  const el = e.target as HTMLElement | null;
  return (
    !!el?.closest("input, textarea, select, [contenteditable=true], [role=menu], [role=listbox]") ||
    document.querySelector("[role=dialog], [role=alertdialog]") !== null
  );
};

// PROTOTYPE (UI audit): ?variant=A|B|C swaps in a throwaway take on the
// board, dev builds only. Remove with prototype-ui/.
export default function KanbanBoardRoute() {
  const { boardId = "" } = useParams();
  const [params] = useSearchParams();
  const variant = import.meta.env.DEV ? params.get("variant") : null;
  if (variant) return <BoardPrototype boardId={boardId} variant={variant} />;
  return <KanbanBoardPage />;
}

function KanbanBoardPage() {
  const { boardId = "" } = useParams();
  const queryClient = useQueryClient();
  const [actionError, setActionError] = useState("");
  // ?card=<id> opens that card's editor, as a Feed note links to it.
  // ?week=<Monday> shows that week of a weekly board; none, the current one.
  const [searchParams, setSearchParams] = useSearchParams();
  const weekParam = searchParams.get("week") ?? undefined;
  const boardKey = weekParam ? ["kanban", "board", boardId, "week", weekParam] : ["kanban", "board", boardId];
  // The card open in the editor is in the URL, as its own history entry
  // over the board: Back (a phone's back gesture too) closes it and stays on
  // the board.
  const editingId = searchParams.get("card");
  const location = useLocation();
  const navigate = useNavigate();
  // from: the card an open card was opened from, inside its editor.
  const entry = location.state as { cardEntry?: boolean; panelEntry?: boolean; from?: string } | null;
  const cardEntry = entry?.cardEntry === true;
  // The board's dialogs are in the URL too, as ?panel=<name>, each its own
  // history entry: a phone's Back closes the dialog and stays on the board.
  // ?backlog (This week's link) is the Backlog's older spelling.
  const panel = searchParams.get("panel") ?? (searchParams.has("backlog") ? "backlog" : null);
  const panelEntry = entry?.panelEntry === true;
  // The column dialog: adding one ("new"), editing one, or closed.
  const [columnDialog, setColumnDialog] = useState<KanbanColumn | "new" | null>(null);
  const archivedOpen = panel === "archived";
  const labelsOpen = panel === "labels";
  const templatesOpen = panel === "templates";
  const backlogOpen = panel === "backlog";
  const reviewOpen = panel === "review";
  const [view, setViewState] = useState<View>(readView);
  const setView = (v: View) => {
    setViewState(v);
    saveView(v);
  };
  const shortcutsOpen = panel === "shortcuts";
  const [filter, setFilter] = useState<KanbanFilter>(noFilter);
  // Subtasks show inside their parent, off the columns, until shown.
  const [showSubtasks, setShowSubtasksState] = useState(readShowSubtasks);
  const setShowSubtasks = (show: boolean) => {
    setShowSubtasksState(show);
    saveShowSubtasks(show);
  };
  const filterRef = useRef<HTMLInputElement>(null);
  // Right after the board switches to weekly: offer its plan and review
  // reminders.
  const [offerReminders, setOfferReminders] = useState(false);
  const closeOffer = useCallback(() => setOfferReminders(false), []);
  // The new-card dialog: open with the column it starts in, if one was picked.
  const [newCard, setNewCard] = useState<{ columnId?: string; parentId?: string; week?: string | null } | null>(null);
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
  const shown = boardColumns(columns, filter, showSubtasks);
  const filtering = isFiltering(filter);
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
  // setParam sets or (with null) drops one of the page's URL parameters.
  const setParam = (name: string, value: string | null) =>
    setSearchParams(
      (prev) => {
        if (value === null && !prev.has(name)) return prev;
        const next = new URLSearchParams(prev);
        if (value === null) next.delete(name);
        else next.set(name, value);
        return next;
      },
      // Keeps the mark that an open card is its own history entry.
      { replace: true, state: location.state },
    );
  const openCard = (id: string) =>
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set("card", id);
        return next;
      },
      { state: { cardEntry: true } },
    );
  // Closing goes back past the card's entry, or, for one opened before it
  // had an entry, drops it from the URL.
  const closeCard = () => (cardEntry ? navigate(-1) : setParam("card", null));
  // A link straight to a card (from the Feed or This week) puts the board
  // under it in history, so Back from the card lands on the board too.
  const linkedCard = useRef(!cardEntry && editingId !== null);
  useEffect(() => {
    if (!linkedCard.current) return;
    linkedCard.current = false;
    const card = new URLSearchParams(window.location.search);
    const under = new URLSearchParams(card);
    under.delete("card");
    navigate({ search: under.toString() }, { replace: true });
    navigate({ search: card.toString() }, { state: { cardEntry: true } });
  });
  // openPanel opens one of the board's dialogs as a history entry over the
  // board (in place of another dialog already open, so Back still lands on
  // the board).
  const openPanel = (name: Panel) => {
    const next = new URLSearchParams(window.location.search);
    next.delete("backlog");
    next.set("panel", name);
    if (panel !== null) navigate({ search: next.toString() }, { replace: true, state: location.state });
    else navigate({ search: next.toString() }, { state: { ...entry, panelEntry: true } });
  };
  const openPanelRef = useRef(openPanel);
  openPanelRef.current = openPanel;
  // closePanel goes back past the dialog's entry, or, for one opened from a
  // link, drops it from the URL.
  const closePanel = () => {
    if (panel === null) return;
    if (panelEntry) navigate(-1);
    else {
      const next = new URLSearchParams(window.location.search);
      next.delete("panel");
      next.delete("backlog");
      navigate({ search: next.toString() }, { replace: true, state: location.state });
    }
  };
  // openCardFromPanel swaps the open dialog's entry for the card's, so Back
  // from the card goes to the board.
  const openCardFromPanel = (id: string) => {
    const next = new URLSearchParams(window.location.search);
    next.delete("panel");
    next.delete("backlog");
    next.set("card", id);
    navigate({ search: next.toString() }, { replace: panelEntry, state: { cardEntry: true } });
  };
  // The Calendar view's cards: all the board's, every week's and the
  // Backlog's on a weekly board, under the filter. An open card reads them
  // too: it may be a subtask in another week, and links pick from them.
  const allCardsQuery = useQuery({
    queryKey: ["kanban", "board", boardId, "cards"],
    queryFn: () => fetchKanbanCards(boardId),
    enabled: view === "calendar" || editingId !== null,
  });
  const calendarCards = dueCards([
    {
      board: { id: boardId, name: board?.name ?? "" },
      cards: (allCardsQuery.data ?? []).filter((k) => cardMatches(k, filter)),
    },
  ]);
  const showWeek = (week: string) => setParam("week", week === currentWeek ? null : week);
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
    onSuccess: (_, to) => setOfferReminders(to === "weekly"),
    onError: (err) => setActionError(errorText(err, "Couldn't change how this board runs")),
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["kanban", "board", boardId] });
      queryClient.invalidateQueries({ queryKey: ["kanban", "boards"] });
    },
  });
  const defaultMutation = useMutation({
    mutationFn: (on: boolean) => queue.setDefault(on),
    onMutate: () => setActionError(""),
    onError: (err) => setActionError(errorText(err, "Couldn't change the default board")),
    // Setting one clears the others, so every board reads again.
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["kanban"] }),
  });
  // The only board is the default, and stays so until another is made.
  const boardsQuery = useQuery({ queryKey: ["kanban", "boards"], queryFn: fetchKanbanBoards });
  const allBoards = withQueuedBoards(boardsQuery.data, outbox.items);
  const lone = allBoards?.length === 1;
  const isDefault = !!board?.default || defaultBoardOf(allBoards)?.id === boardId;
  const queued = primary(outbox.items).filter((i) => (i.shows as KanbanShows | undefined)?.board_id === boardId);
  // A label change shows on the board's cards as well as in the label list.
  const refreshLabels = () => queryClient.invalidateQueries({ queryKey: boardKey });
  const fail = (fallback: string) => (err: unknown) => setActionError(errorText(err, fallback));

  // A completed card's due is never overdue: the work is finished.
  const dueLabel = (card: KanbanCard): DueLabel | null => cardDueLabel(card, new Date(), timezoneQuery.data?.timezone);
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
  // A drop or key move made while a filter hides cards names its slot among
  // the cards shown: place it among all of them.
  const requestShownMove = (move: Move) => {
    if (shown === columns) return requestMove(move);
    const ids = (cols: KanbanColumn[]) => (cols.find((c) => c.id === move.columnId)?.cards ?? []).map((k) => k.id);
    requestMove({ ...move, index: fullIndex(ids(columns), ids(shown), move.cardId, move.index) });
  };

  const startNewCard = (columnId?: string) => {
    setActionError("");
    setNewCard(columnId ? { columnId } : {});
    openPanel("new");
  };
  const canAdd = columns.length > 0 && !pastWeek;

  // Single-key shortcuts, as in a tracker: C makes a card, / filters, ?
  // lists them. The listener stays put and reads the latest state.
  const canAddRef = useRef(canAdd);
  canAddRef.current = canAdd;
  // A card open, or still closing, takes the keys: its close goes back in
  // history, which would take a dialog opened meanwhile with it. Set below,
  // once the card is found: one in the URL that isn't on the board (moved
  // or deleted) shows nothing, and takes nothing.
  const cardOpenRef = useRef(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || typing(e) || cardOpenRef.current) return;
      if (e.key === "c" && canAddRef.current) {
        e.preventDefault();
        setActionError("");
        setNewCard({});
        openPanelRef.current("new");
      } else if (e.key === "/") {
        e.preventDefault();
        filterRef.current?.focus();
      } else if (e.key === "?") {
        e.preventDefault();
        openPanelRef.current("shortcuts");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const editing =
    columns.flatMap((c) => c.cards ?? []).find((k) => k.id === editingId) ??
    backlog?.find((k) => k.id === editingId) ??
    allCardsQuery.data?.find((k) => k.id === editingId) ??
    null;
  const fromId = entry?.from;
  const fromCard = fromId
    ? (columns.flatMap((c) => c.cards ?? []).find((k) => k.id === fromId) ??
      backlog?.find((k) => k.id === fromId) ??
      allCardsQuery.data?.find((k) => k.id === fromId))
    : undefined;
  cardOpenRef.current = editing !== null;

  if (boardQuery.error instanceof KanbanBoardNotFoundError && !board) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-6 md:px-6">
        <p className="text-sm text-muted-foreground">{boardQuery.error.message}.</p>
        <Button asChild variant="outline" className="mt-3 min-h-11">
          <Link to="/dashboard/kanban" state={{ allBoards: true }}>Back to boards</Link>
        </Button>
      </div>
    );
  }

  const cards = columns.flatMap((c) => c.cards ?? []);
  const progress = progressOf(cards);
  // The cards the columns hold as shown, subtasks hidden or not.
  const boardCount = boardColumns(columns, noFilter, showSubtasks).reduce((n, c) => n + (c.cards?.length ?? 0), 0);
  const shownCount = shown.reduce((n, c) => n + (c.cards?.length ?? 0), 0);
  const columnMenu = (column: KanbanColumn, i: number) => (
    <ColumnMenu
      column={column}
      index={i}
      count={columns.length}
      vertical={view === "list"}
      onEdit={() => {
        setActionError("");
        setColumnDialog(column);
      }}
      onMove={(index) => columnMutation.mutate({ kind: "move", column, index })}
      onDelete={() => columnMutation.mutate({ kind: "delete", column })}
    />
  );

  return (
    // Board and List fill the page and scroll inside it; the Calendar runs
    // as long as it needs, so the page scrolls it past the bottom nav.
    <div className={cn("flex min-h-0 flex-col", view === "calendar" ? "min-h-full pb-6" : "h-full")}>
      {/* The board's header: what it is, how it runs, how it's laid out. */}
      {/* Labels show by the header's own width, not the window's, so the
          sidebar open or not, nothing runs under anything; short of room
          even for icons, the tools wrap to a row of their own. */}
      <div className="@container flex flex-wrap items-center gap-2 border-b border-border px-4 py-2 md:px-6">
        <div className="@container/title flex w-full min-w-0 items-center gap-2.5 md:w-auto md:flex-1 md:basis-56">
          <BoardMark name={board?.name} />
          <h1 className="min-w-0 truncate text-base font-semibold tracking-tight md:text-lg">
            {board?.name ?? <span className="inline-block h-5 w-40 animate-pulse rounded bg-muted align-middle" />}
          </h1>
          <Button
            variant="outline"
            className={cn(
              "h-11 w-11 shrink-0 gap-1.5 rounded-full p-0 text-xs md:h-7 md:w-7 @xs/title:w-auto @xs/title:px-3",
              weekly && "border-primary/50 bg-primary/10 text-foreground",
            )}
            aria-pressed={weekly}
            aria-label="Weekly"
            disabled={!board || cadenceMutation.isPending}
            title={weekly ? "Weekly: one week at a time, the rest in the Backlog" : "Run this board week by week"}
            onClick={() => cadenceMutation.mutate(weekly ? "continuous" : "weekly")}
          >
            <CalendarDays className="h-3.5 w-3.5" aria-hidden />
            <span className="hidden @xs/title:inline">Weekly</span>
          </Button>
          <Button
            variant="outline"
            className={cn(
              "h-11 w-11 shrink-0 gap-1.5 rounded-full p-0 text-xs md:h-7 md:w-7 @sm/title:w-auto @sm/title:px-3",
              isDefault && "border-primary/50 bg-primary/10 text-foreground",
            )}
            aria-pressed={isDefault}
            aria-label="Default board"
            disabled={!board || lone}
            title={
              lone
                ? `The only board is the default. ${defaultBoardHint}`
                : isDefault
                  ? defaultBoardHint
                  : "Make this the default board"
            }
            // Not disabled while saving, which would dim the pill it just
            // lit; a second tap waits for the first instead.
            onClick={() => !defaultMutation.isPending && defaultMutation.mutate(!isDefault)}
          >
            <Star
              className={cn("h-3.5 w-3.5 transition-transform", isDefault && "scale-110 fill-primary text-primary")}
              aria-hidden
            />
            <span className="hidden @sm/title:inline">Default</span>
          </Button>
        </div>
        <div className="flex w-full items-center gap-1 md:w-auto">
          <div role="group" aria-label="View" className="mr-1 flex rounded-lg border border-border p-0.5">
            {(
              [
                ["board", "Board", Columns3],
                ["list", "List", Rows3],
                ["calendar", "Calendar", CalendarRange],
              ] as const
            ).map(([v, name, Icon]) => (
              <Button
                key={v}
                variant="ghost"
                aria-pressed={view === v}
                aria-label={name}
                title={`${name} view`}
                className={cn(
                  "h-11 gap-1.5 px-2.5 text-xs text-muted-foreground md:h-7",
                  view === v && "bg-muted text-foreground",
                )}
                onClick={() => setView(v)}
              >
                <Icon className="h-4 w-4" aria-hidden />
                <span className="hidden @5xl:inline">{name}</span>
              </Button>
            ))}
          </div>
          <Button
            variant="ghost"
            aria-label="Labels"
            title="Manage labels"
            className="h-11 gap-1.5 px-2.5 text-xs text-muted-foreground hover:text-foreground md:h-8"
            onClick={() => openPanel("labels")}
          >
            <Tag className="h-4 w-4" aria-hidden />
            <span className="hidden @5xl:inline">Labels</span>
          </Button>
          <Button
            variant="ghost"
            aria-label="Templates"
            title="Card templates"
            className="h-11 gap-1.5 px-2.5 text-xs text-muted-foreground hover:text-foreground md:h-8"
            onClick={() => openPanel("templates")}
          >
            <LayoutTemplate className="h-4 w-4" aria-hidden />
            <span className="hidden @5xl:inline">Templates</span>
          </Button>
          <Button
            variant="ghost"
            aria-label="Archived"
            title="Archived cards"
            className="h-11 gap-1.5 px-2.5 text-xs text-muted-foreground hover:text-foreground md:h-8"
            onClick={() => openPanel("archived")}
          >
            <Archive className="h-4 w-4" aria-hidden />
            <span className="hidden @5xl:inline">Archived</span>
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Keyboard shortcuts"
            title="Keyboard shortcuts (?)"
            className="hidden h-8 w-8 text-muted-foreground hover:text-foreground md:inline-flex"
            onClick={() => openPanel("shortcuts")}
          >
            <Keyboard className="h-4 w-4" aria-hidden />
          </Button>
          {canAdd && (
            <Button className="ml-auto h-11 gap-1.5 px-3 md:ml-1 md:h-8" onClick={() => startNewCard()}>
              <Plus className="h-4 w-4" aria-hidden />
              New card
              <Kbd className="border-primary-foreground/30 bg-transparent text-primary-foreground/80">C</Kbd>
            </Button>
          )}
        </div>
      </div>

      {/* Filtering: words and labels; what doesn't match steps aside. */}
      <div className="flex items-center gap-1 border-b border-border px-2 py-1 md:gap-2 md:px-4">
        <label className="relative flex min-w-0 flex-1 items-center sm:max-w-xs">
          <span className="sr-only">Filter cards</span>
          <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-muted-foreground" aria-hidden />
          <input
            ref={filterRef}
            type="search"
            value={filter.text}
            onChange={(e) => setFilter((f) => ({ ...f, text: e.target.value }))}
            onKeyDown={(e) => {
              // Escape clears the whole filter, labels too.
              if (e.key === "Escape") {
                setFilter(noFilter);
                e.currentTarget.blur();
              }
            }}
            placeholder="Filter…"
            className="h-11 w-full rounded-md border border-transparent bg-transparent pl-8 pr-8 text-[13px] outline-none placeholder:text-muted-foreground hover:border-border focus-visible:border-border focus-visible:bg-muted/30 md:h-8"
          />
          <Kbd className="pointer-events-none absolute right-2">/</Kbd>
        </label>
        {view !== "calendar" && (
          <Button
            variant="ghost"
            aria-pressed={showSubtasks}
            aria-label="Show subtasks"
            title={showSubtasks ? "Subtasks show on the board: hide them in their parents" : "Subtasks show inside their parents: show them on the board too"}
            className={cn(
              "h-11 min-w-11 shrink-0 gap-1.5 px-2.5 text-xs text-muted-foreground hover:text-foreground md:h-8 md:min-w-0",
              showSubtasks && "bg-muted text-foreground",
            )}
            onClick={() => setShowSubtasks(!showSubtasks)}
          >
            <ListTree className="h-4 w-4" aria-hidden />
            <span className="hidden sm:inline">Subtasks</span>
          </Button>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              aria-label="Filter by label"
              title="Filter by label"
              className={cn(
                "h-11 min-w-11 shrink-0 gap-1.5 px-2.5 text-xs text-muted-foreground hover:text-foreground md:h-8 md:min-w-0",
                filter.labels.length > 0 && "bg-muted text-foreground",
              )}
            >
              <ListFilter className="h-4 w-4" aria-hidden />
              <span className="hidden sm:inline">Labels</span>
              {filter.labels.length > 0 && (
                <span className="font-mono tabular-nums text-muted-foreground">{filter.labels.length}</span>
              )}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Cards with any of</DropdownMenuLabel>
            <DropdownMenuSeparator />
            {boardLabels.length === 0 ? (
              <p className="px-2 py-1.5 text-xs text-muted-foreground">This board has no labels yet.</p>
            ) : (
              boardLabels.map((l) => (
                <DropdownMenuCheckboxItem
                  key={l.id}
                  className="min-h-11 gap-2.5 pr-3 md:min-h-8"
                  checked={filter.labels.includes(l.id)}
                  onSelect={(e) => e.preventDefault()}
                  onCheckedChange={(on) =>
                    setFilter((f) => ({
                      ...f,
                      labels: on ? [...f.labels, l.id] : f.labels.filter((id) => id !== l.id),
                    }))
                  }
                >
                  <LabelDot label={l} />
                  <span className="truncate">{l.name}</span>
                </DropdownMenuCheckboxItem>
              ))
            )}
          </DropdownMenuContent>
        </DropdownMenu>
        {filtering && (
          <>
            <span
              className="shrink-0 font-mono text-[10px] uppercase tabular-nums tracking-[0.18em] text-muted-foreground"
              role="status"
              aria-label={`${shownCount} of ${boardCount} cards`}
            >
              {shownCount}/{boardCount}
            </span>
            <Button
              variant="ghost"
              aria-label="Clear"
              title="Clear the filter"
              className="h-11 min-w-11 shrink-0 gap-1 px-2 text-xs text-muted-foreground hover:text-foreground md:h-8 md:min-w-0"
              onClick={() => setFilter(noFilter)}
            >
              <X className="h-3.5 w-3.5" aria-hidden />
              <span className="hidden sm:inline">Clear</span>
            </Button>
          </>
        )}
        <div className="ml-auto shrink-0">
          <OutboxCount
            items={queued}
            actions={{
              retry: (item) => void outbox.retry(item.key),
              discard: (item) => void outbox.discard(item.key),
              copy: (item) => {
                const shows = item.shows as KanbanShows | undefined;
                if (shows?.card) {
                  void copyText([shows.card.title, shows.card.description].filter(Boolean).join("\n\n"));
                } else if (shows?.column) void copyText(shows.column.name);
                else if (shows?.label) void copyText(shows.label.name);
              },
            }}
          />
        </div>
      </div>

      {weekly && shownWeek && (
        <WeekBar
          week={shownWeek}
          current={currentWeek}
          status={weekStatus(shownWeek, new Date(), tz)}
          progress={progress}
          backlogCount={backlog?.length}
          onWeek={showWeek}
          onBacklog={() => openPanel("backlog")}
          onReview={() => openPanel("review")}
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
      {actionError && (
        <p role="alert" className="mx-4 mt-3 text-sm text-destructive md:mx-6">
          {actionError}
        </p>
      )}

      {boardQuery.error && !(boardQuery.error instanceof KanbanBoardNotFoundError) && !board && (
        <div className="mt-6 px-4 md:px-6">
          <p className="text-sm text-destructive">Couldn't load this board.</p>
          <Button variant="outline" className="mt-2 min-h-11" onClick={() => boardQuery.refetch()}>
            Retry
          </Button>
        </div>
      )}

      {view === "calendar" ? (
        <DueCalendar
          className="mt-4 px-4 md:px-6"
          cards={calendarCards}
          loading={allCardsQuery.isLoading}
          showFeeds={isDefault && readDefaultBoardCalendars()}
          onOpen={(c) => openCard(c.card.id)}
        />
      ) : view === "list" ? (
        <BoardList
          columns={shown}
          loading={boardQuery.isLoading}
          dueLabel={dueLabel}
          onOpenCard={openCard}
          onMove={requestShownMove}
          onDragStart={() => setActionError("")}
          onAddCard={pastWeek ? undefined : startNewCard}
          menu={columnMenu}
        />
      ) : (
        <BoardColumns
          className="mt-4"
          columns={shown}
          loading={boardQuery.isLoading}
          dueLabel={dueLabel}
          onOpenCard={openCard}
          onMove={requestShownMove}
          onDragStart={() => setActionError("")}
          onAddCard={pastWeek ? undefined : startNewCard}
          menu={columnMenu}
          after={
            columns.length > 0 && (
              <Button
                variant="ghost"
                className="h-11 w-11 shrink-0 snap-start self-start text-muted-foreground hover:text-foreground md:h-9 md:w-auto md:px-3"
                aria-label="Add column"
                onClick={() => {
                  setActionError("");
                  setColumnDialog("new");
                }}
              >
                <Plus className="h-4 w-4" aria-hidden />
                <span className="hidden md:inline">Add column</span>
              </Button>
            )
          }
        />
      )}

      {board && <WeekRemindersOffer boardName={board.name} open={offerReminders} onClose={closeOffer} />}

      <LabelsDialog
        boardId={boardId}
        columns={columns}
        open={labelsOpen}
        labels={boardLabels}
        onClose={closePanel}
        onChanged={refreshLabels}
      />

      <TemplatesDialog
        boardId={boardId}
        open={templatesOpen}
        labels={boardLabels}
        onClose={closePanel}
      />

      <ArchivedDialog
        boardId={boardId}
        open={archivedOpen}
        columns={columns}
        onClose={closePanel}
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
          onClose={closePanel}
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
          onClose={closePanel}
          onOpenCard={openCardFromPanel}
          onChanged={refresh}
        />
      )}

      <NewCardDialog
        boardId={boardId}
        boardName={board?.name}
        week={weekly ? shownWeek : undefined}
        state={panel === "new" ? (newCard ?? {}) : null}
        columns={columns}
        labels={boardLabels}
        onClose={closePanel}
        onCreated={(card, keepOpen) => {
          if (!keepOpen) closePanel();
          // A card the filter would hide would seem lost: show everything.
          if (filtering && !cardMatches(card, filter)) setFilter(noFilter);
          refresh();
        }}
      />

      <ShortcutsDialog open={shortcutsOpen} onClose={closePanel} />

      <CardEditor
        key={`card-${editing?.id ?? "none"}`}
        boardId={boardId}
        boardName={board?.name}
        card={editing}
        columns={columns}
        labels={boardLabels}
        currentWeek={weekly ? currentWeek : undefined}
        onClose={closeCard}
        onSaved={refresh}
        onMove={(columnId) => editing && requestMove({ cardId: editing.id, columnId, index: Number.MAX_SAFE_INTEGER })}
        // A subtask or parent opens over the card as its own history entry:
        // Back, and closing it, go to the card it came from
        // (coregateway#186).
        onOpenCard={(id) => {
          const next = new URLSearchParams(window.location.search);
          next.set("card", id);
          navigate({ search: next.toString() }, { state: { cardEntry: true, from: editing?.id } });
        }}
        back={
          cardEntry && entry?.from && fromCard ? { title: fromCard.title, onBack: () => navigate(-1) } : undefined
        }
        // The card, moved to another board, opens there (coregateway#183).
        // Closing it there leaves that board open: the card's entry gives
        // way to the board, and the card opens over it.
        onTransferred={(target) => {
          if (!editing) return;
          navigate(`/dashboard/kanban/${target}`, { replace: true });
          navigate(`/dashboard/kanban/${target}?card=${encodeURIComponent(editing.id)}`, { state: { cardEntry: true } });
        }}
        // In the middle of the screen at every width, as New card opens
        // (coregateway#182).
        asSheet
        // New card over the open card, its parent picked: on a weekly
        // board, in the parent's week (the current one for an ended week).
        onNewSubtask={(parent) => {
          setActionError("");
          setNewCard({
            parentId: parent.id,
            ...(weekly && {
              week: parent.week === undefined || isPastWeek(parent.week, currentWeek) ? currentWeek : parent.week,
            }),
          });
          openPanel("new");
        }}
      />
    </div>
  );
}
