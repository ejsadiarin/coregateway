// Panel names a board dialog held in the URL (?panel=…).
type Panel = "backlog" | "review" | "archived" | "labels" | "templates" | "shortcuts" | "new";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useNavigationType, useParams, useSearchParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Archive,
  CalendarDays,
  Keyboard,
  LayoutTemplate,
  MoreHorizontal,
  Plus,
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
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useOutbox } from "@/contexts/outbox-context";
import { useStable } from "@/hooks/use-stable";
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
import { cardDueLabel, todayIn } from "@/lib/kanban-schedule";
import { useToast } from "@/components/ui/toast";
import { dueCards, type DueCard } from "@/lib/due-calendar";
import { primary } from "@/lib/outbox";
import { cn } from "@/lib/utils";
import { dueThisWeek, isPastWeek, mondayOf, weekStatus } from "@/lib/weeks";
import { OutboxCount } from "@/pages/dashboard/feed/outbox-list";
import type { KanbanBoard, KanbanCadence, KanbanCard, KanbanColumn, KanbanReminder } from "@/types/kanban";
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
  readListGroup,
  saveListGroup,
  type ListGroup,
  saveShowSubtasks,
  saveView,
  type DueLabel,
  type Move,
  type View,
} from "./board-logic";
import { BoardColumns } from "./columns";
import { fullIndex, moveCard } from "./drop";
import { withQueuedBacklog, withQueuedBoard, withQueuedBoards, withQueuedLabels, type KanbanShows } from "./kanban-outbox";
import { BoardMark, LabelDot, StatusIcon } from "./kanban-ui";
import { Kbd } from "@/components/ui/kbd";
import { CardPeek } from "./card-peek";
import { DisplayMenu, views } from "./display-menu";
import { BoardGraph } from "./graph-view";
import { BoardList } from "./list-view";
import { DueCalendar } from "./calendar";
import { NewCardDialog } from "./new-card";
import { useKanbanQueue } from "./use-kanban-queue";
import { DueStrip } from "./week-flags";
import { WeekRemindersOffer } from "./week-reminders";
import { ReviewDialog, WeekGoal, WeekGoalButton } from "./week-review";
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

const noColumns: KanbanColumn[] = [];

// historyIndex is where the page stands in the history, as the router counts.
const historyIndex = () => (window.history.state as { idx?: number } | null)?.idx ?? 0;

export default function KanbanBoardPage() {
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
  const navigationType = useNavigationType();
  // from: the card an open card was opened from, inside its editor.
  const entry = location.state as { cardEntry?: boolean; panelEntry?: boolean; from?: string; spare?: boolean; overBoard?: boolean } | null;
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
  // The List view's rows, by status or by when they're due.
  const [listGroup, setListGroupState] = useState<ListGroup>(readListGroup);
  const setListGroup = (g: ListGroup) => {
    setListGroupState(g);
    saveListGroup(g);
  };
  // The card peeked at, and the cards picked for a bulk change.
  const [peekId, setPeekId] = useState<string | null>(null);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const toggleSelect = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const { showToast } = useToast();
  const [filter, setFilter] = useState<KanbanFilter>(noFilter);
  // The Graph view's cards with no link too.
  const [graphAll, setGraphAll] = useState(false);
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
  const [newCard, setNewCard] = useState<{ columnId?: string; parentId?: string; week?: string | null; date?: string } | null>(null);
  const boardQuery = useQuery({
    queryKey: boardKey,
    queryFn: () => fetchKanbanBoard(boardId, weekParam),
    retry: (count, err) => !(err instanceof KanbanBoardNotFoundError) && count < 3,
  });
  const outbox = useOutbox();
  // The board as coreban has it with every queued write replayed on top, so
  // a board made offline opens with its columns and cards at once
  // (coregateway#97).
  // It and what the views are given below keep their identity until they
  // change: the views are memoised, so opening a card doesn't draw every
  // other card again.
  const board = useMemo(() => withQueuedBoard(boardQuery.data, outbox.items, boardId), [boardQuery.data, outbox.items, boardId]);
  const columns = board?.columns ?? noColumns;
  // A list by date has every card with a date on its day, a subtask too.
  const subtasksShown = showSubtasks || (view === "list" && listGroup === "when" && "dated");
  const shown = useMemo(() => boardColumns(columns, filter, subtasksShown), [columns, filter, subtasksShown]);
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
  // A closed card leaves its entry behind, spare, and the next card takes it.
  // Closing by a step back made the next card wait for that step, which
  // Chrome on Android can hold for seconds while nothing on screen moves.
  const spare = entry?.spare === true;
  const [again, setAgain] = useState(0);
  const openCard = (id: string) => {
    // Still on its way back from a subtask: opened once it is there.
    if (leaving.current) {
      tapped.current = id;
      return;
    }
    // The same card, tapped while it fades out, opens afresh.
    if (id === editingId) setAgain((n) => n + 1);
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete("panel");
        next.delete("backlog");
        next.set("card", id);
        return next;
      },
      // In place of a card or a dialog still fading out, too.
      { replace: spare || panelEntry || (entry?.overBoard === true && !entry.from), state: { cardEntry: true, overBoard: true } },
    );
  };
  const leaving = useRef(false);
  const tapped = useRef<string | null>(null);
  const openCardRef = useRef(openCard);
  openCardRef.current = openCard;
  useEffect(() => {
    leaving.current = false;
    const id = tapped.current;
    tapped.current = null;
    if (id) openCardRef.current(id);
  }, [location.key]);
  // Closing gives the card's entry back to the board under it (overBoard).
  // A card opened from another card, or from another page such as Home, goes
  // back there, and one opened before it had an entry drops out of the URL.
  const closeCard = () => {
    // It reports once it has faded out. A card tapped meanwhile is in the
    // URL already, though not yet drawn: that one stays.
    if (new URLSearchParams(window.location.search).get("card") !== editingId) return;
    if (cardEntry && (entry?.from || !entry?.overBoard)) {
      leaving.current = true;
      navigate(-1);
      return;
    }
    const next = new URLSearchParams(window.location.search);
    next.delete("card");
    navigate({ search: next.toString() }, { replace: true, state: cardEntry ? { spare: true } : location.state });
  };
  // Back from a spare entry lands on the board it already shows, so it goes
  // on to what was before it.
  const last = useRef({ spare, idx: historyIndex() });
  useEffect(() => {
    const was = last.current;
    last.current = { spare, idx: historyIndex() };
    if (navigationType === "POP" && was.spare && last.current.idx < was.idx) navigate(-1);
  }, [location.key, spare, navigationType, navigate]);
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
    navigate({ search: card.toString() }, { state: { cardEntry: true, overBoard: true } });
  });
  // openPanel opens one of the board's dialogs as a history entry over the
  // board (in place of another dialog already open, so Back still lands on
  // the board).
  const openPanel = (name: Panel) => {
    const next = new URLSearchParams(window.location.search);
    next.delete("backlog");
    next.set("panel", name);
    if (panel !== null) navigate({ search: next.toString() }, { replace: true, state: location.state });
    else navigate({ search: next.toString() }, { replace: spare, state: { ...entry, spare: undefined, panelEntry: true } });
  };
  const openPanelRef = useRef(openPanel);
  openPanelRef.current = openPanel;
  // closePanel takes the dialog out of the URL.
  const closePanel = () => {
    if (panel === null) return;
    // As with a card: one opened while this faded out has its entry.
    const now = new URLSearchParams(window.location.search);
    if ((now.get("panel") ?? (now.has("backlog") ? "backlog" : null)) !== panel) return;
    // Over an open card, back to it; over the board, its entry is spare, as
    // a closed card's is.
    if (panelEntry && cardEntry) {
      leaving.current = true;
      navigate(-1);
      return;
    }
    now.delete("panel");
    now.delete("backlog");
    navigate({ search: now.toString() }, { replace: true, state: panelEntry ? { spare: true } : location.state });
  };
  // openCardFromPanel swaps the open dialog's entry for the card's, so Back
  // from the card goes to the board.
  const openCardFromPanel = (id: string) => {
    const next = new URLSearchParams(window.location.search);
    next.delete("panel");
    next.delete("backlog");
    next.set("card", id);
    navigate({ search: next.toString() }, { replace: panelEntry, state: { cardEntry: true, overBoard: true } });
  };
  // The Calendar view's cards: all the board's, every week's and the
  // Backlog's on a weekly board, under the filter. An open card reads them
  // too: it may be a subtask in another week, and links pick from them.
  const allCardsQuery = useQuery({
    queryKey: ["kanban", "board", boardId, "cards"],
    queryFn: () => fetchKanbanCards(boardId),
    enabled: view === "calendar" || view === "graph" || editingId !== null,
  });
  // The Graph view's: the board's columns as the queue leaves them, and on a
  // weekly board the other weeks' and the Backlog's cards as coreban has them.
  const graphCards = useMemo(() => {
    const onBoard = columns.flatMap((c) => c.cards ?? []);
    const here = new Set(onBoard.map((k) => k.id));
    const elsewhere = weekly ? (allCardsQuery.data ?? []).filter((k) => !here.has(k.id)) : [];
    return [...onBoard, ...elsewhere].filter((k) => cardMatches(k, filter));
  }, [columns, weekly, allCardsQuery.data, filter]);
  const linkCards = useMutation({
    mutationFn: ({ card, blocker, on }: { card: KanbanCard; blocker: KanbanCard; on: boolean }) =>
      queue.setBlocker(card.id, blocker, on),
    onMutate: () => setActionError(""),
    onSuccess: (_, { card, blocker, on }) => {
      if (!on) return;
      showToast(`“${card.title}” waits for “${blocker.title}”`, "success", {
        label: "Undo",
        onClick: () => linkCards.mutate({ card, blocker, on: false }),
      });
    },
    onError: (err) => setActionError(errorText(err, "Couldn't link these cards")),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["kanban", "board", boardId] }),
  });
  const boardName = board?.name ?? "";
  const [calendarCards, undatedCards] = useMemo(() => {
    const at = { id: boardId, name: boardName };
    const matching = (allCardsQuery.data ?? []).filter((k) => cardMatches(k, filter));
    return [
      dueCards([{ board: at, cards: matching }]),
      matching
        .filter((k) => !k.due && !k.archived_at && k.status !== "done" && !k.parent_id)
        .map((card) => ({ card, board: at })),
    ];
  }, [allCardsQuery.data, filter, boardId, boardName]);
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
  // Read again every five minutes at most, for a time that passes.
  const ownerZone = timezoneQuery.data?.timezone;
  const clock = Math.floor(Date.now() / 300_000);
  const dueLabel = useCallback(
    (card: KanbanCard): DueLabel | null => cardDueLabel(card, new Date(), ownerZone),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- clock is what makes it read again
    [ownerZone, clock],
  );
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

  // where finds a card's column and place in it.
  const where = (cardId: string) => {
    for (const c of columns) {
      const i = (c.cards ?? []).findIndex((k) => k.id === cardId);
      if (i >= 0) return { column: c, index: i, card: c.cards![i] };
    }
    return null;
  };
  // requestMove skips drops that leave the card where it already is. A
  // move to another column says so, with Undo to put it back.
  const requestMove = (move: Move, { undo = true }: { undo?: boolean } = {}) => {
    if (moveCard(columns, move.cardId, move.columnId, move.index) === columns) return;
    if (pastWeek) {
      // Reopening a card there would plan it out of its week.
      setActionError("A past week is a record: its cards stay as they were.");
      return;
    }
    setActionError("");
    const from = where(move.cardId);
    moveMutation.mutate(move);
    const to = columns.find((c) => c.id === move.columnId);
    if (undo && from && to && from.column.id !== to.id) {
      showToast(`Moved to ${to.name}`, "success", {
        label: "Undo",
        onClick: () => moveMutation.mutate({ cardId: move.cardId, columnId: from.column.id, index: from.index }),
      });
    }
  };
  // moveSelected sends every picked card to the end of one column, in board
  // order, gliding; one toast, one Undo for them all.
  const moveSelected = (columnId: string) => {
    const to = columns.find((c) => c.id === columnId);
    const picked = columns.flatMap((c) => (c.cards ?? []).filter((k) => selected.has(k.id) && c.id !== columnId));
    if (!to || picked.length === 0 || pastWeek) {
      setSelected(new Set());
      return;
    }
    const back = picked.map((k) => where(k.id)!).map((w) => ({ cardId: w.card.id, columnId: w.column.id, index: w.index }));
    for (const k of picked) moveMutation.mutate({ cardId: k.id, columnId, index: Number.MAX_SAFE_INTEGER });
    setSelected(new Set());
    showToast(`${picked.length} ${picked.length === 1 ? "card" : "cards"} moved to ${to.name}`, "success", {
      label: "Undo",
      onClick: () => {
        for (const b of back) moveMutation.mutate(b);
      },
    });
  };
  // A drop or key move made while a filter hides cards names its slot among
  // the cards shown: place it among all of them.
  const requestShownMove = (move: Move) => {
    if (shown === columns) return requestMove(move);
    const ids = (cols: KanbanColumn[]) => (cols.find((c) => c.id === move.columnId)?.cards ?? []).map((k) => k.id);
    requestMove({ ...move, index: fullIndex(ids(columns), ids(shown), move.cardId, move.index) });
  };

  const startNewCard = (columnId?: string, date?: string) => {
    setActionError("");
    setNewCard({ columnId, date });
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
      } else if (e.key === "Escape") {
        setSelected((prev) => (prev.size ? new Set() : prev));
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

  // The memoised views' handlers.
  const viewOpenCard = useStable(openCard);
  const viewMove = useStable(requestShownMove);
  const viewAddCard = useStable(startNewCard);
  const viewToggleSelect = useStable(toggleSelect);
  const viewDragStart = useCallback(() => setActionError(""), []);
  const viewOpenDue = useStable((c: DueCard) => openCard(c.card.id));
  const viewReminders = useCallback((r: KanbanReminder) => r.card?.board_id === boardId, [boardId]);
  const viewLink = useStable((card: KanbanCard, blocker: KanbanCard) => linkCards.mutate({ card, blocker, on: true }));
  const showAllInGraph = useCallback(() => setGraphAll(true), []);
  const canLink = useMemo(() => graphCards.some((k) => k.blocked_by), [graphCards]);
  const columnMenu = useStable((column: KanbanColumn, i: number) => (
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
  ));
  const hasColumns = columns.length > 0;
  const addColumn = useMemo(
    () =>
      hasColumns && (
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
      ),
    [hasColumns],
  );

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
  const boardCount = boardColumns(columns, noFilter, subtasksShown).reduce((n, c) => n + (c.cards?.length ?? 0), 0);
  const shownCount = shown.reduce((n, c) => n + (c.cards?.length ?? 0), 0);

  return (
    // Board and List fill the page and scroll inside it; the Calendar runs
    // as long as it needs, so the page scrolls it past the bottom nav.
    <div className={cn("flex min-h-0 flex-col", view === "calendar" ? "min-h-full pb-6" : "h-full")}>
      {/* The board's header: what it is, how it runs, how it's laid out. */}
      {/* Labels show by the header's own width, not the window's, so the
          sidebar open or not, nothing runs under anything; short of room
          even for icons, the tools wrap to a row of their own. */}
      {/* One row: what the board is, how it's laid out, one menu for the
          rarer tools, and the one primary action. Labels show by the
          header's own width, so the sidebar open or not, nothing crowds. */}
      <div className="@container flex items-center gap-1.5 border-b border-border py-1.5 pl-4 pr-2 md:gap-2 md:px-6">
        <BoardMark name={board?.name} />
        <h1 className="min-w-0 truncate text-base font-semibold tracking-tight md:text-lg">
          {board?.name ?? <span className="inline-block h-5 w-40 animate-pulse rounded bg-muted align-middle" />}
        </h1>
        {/* How the board runs, as quiet marks; both change in the ⋯ menu. */}
        {weekly && (
          <CalendarDays className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-label="Weekly board" role="img" />
        )}
        {isDefault && (
          <Star className="h-3.5 w-3.5 shrink-0 fill-primary text-primary" aria-label="Default board" role="img" />
        )}
        <span className="flex-1" />
        {/* A phone picks the view in the toolbar's Display menu. */}
        <div role="group" aria-label="View" className="hidden shrink-0 rounded-lg border border-border p-0.5 md:flex">
          {views.map(({ view: v, name, icon: Icon }) => (
            <Button
              key={v}
              variant="ghost"
              aria-pressed={view === v}
              aria-label={name}
              title={`${name} view`}
              className={cn(
                "h-7 w-10 gap-1.5 px-0 text-xs text-muted-foreground @4xl:w-auto @4xl:px-2.5",
                view === v && "bg-muted text-foreground",
              )}
              onClick={() => setView(v)}
            >
              <Icon className="h-4 w-4" aria-hidden />
              <span className="hidden @4xl:inline">{name}</span>
            </Button>
          ))}
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Board options"
              title="Board options"
              className="h-11 w-11 shrink-0 text-muted-foreground hover:text-foreground md:h-8 md:w-8"
            >
              <MoreHorizontal className="h-4 w-4" aria-hidden />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-60">
            <DropdownMenuCheckboxItem
              className="min-h-11 gap-2 md:min-h-8"
              checked={weekly}
              disabled={!board || cadenceMutation.isPending}
              onCheckedChange={() => cadenceMutation.mutate(weekly ? "continuous" : "weekly")}
            >
              <CalendarDays className="h-4 w-4" aria-hidden />
              Weekly
              <span className="ml-auto text-[11px] text-muted-foreground">week by week</span>
            </DropdownMenuCheckboxItem>
            <DropdownMenuCheckboxItem
              className="min-h-11 gap-2 md:min-h-8"
              checked={isDefault}
              disabled={!board || lone}
              title={lone ? `The only board is the default. ${defaultBoardHint}` : defaultBoardHint}
              onCheckedChange={() => !defaultMutation.isPending && defaultMutation.mutate(!isDefault)}
            >
              <Star className="h-4 w-4" aria-hidden />
              Default board
            </DropdownMenuCheckboxItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem className="min-h-11 gap-2 md:min-h-8" onSelect={() => openPanel("labels")}>
              <Tag className="h-4 w-4" aria-hidden />
              Labels
            </DropdownMenuItem>
            <DropdownMenuItem className="min-h-11 gap-2 md:min-h-8" onSelect={() => openPanel("templates")}>
              <LayoutTemplate className="h-4 w-4" aria-hidden />
              Templates
            </DropdownMenuItem>
            <DropdownMenuItem className="min-h-11 gap-2 md:min-h-8" onSelect={() => openPanel("archived")}>
              <Archive className="h-4 w-4" aria-hidden />
              Archived cards
            </DropdownMenuItem>
            {/* The Board view has its own Add column after the last one. */}
            {columns.length > 0 && view !== "board" && (
              <DropdownMenuItem
                className="min-h-11 gap-2 md:min-h-8"
                onSelect={() => {
                  setActionError("");
                  setColumnDialog("new");
                }}
              >
                <Plus className="h-4 w-4" aria-hidden />
                Add column
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator className="hidden md:block" />
            <DropdownMenuItem className="hidden min-h-8 gap-2 md:flex" onSelect={() => openPanel("shortcuts")}>
              <Keyboard className="h-4 w-4" aria-hidden />
              Keyboard shortcuts
              <Kbd className="ml-auto">?</Kbd>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        {canAdd && (
          <Button
            // Quiet on a phone, whose bottom bar has the bright one.
            className="h-11 w-11 shrink-0 gap-1.5 px-0 max-md:bg-transparent max-md:text-foreground max-md:shadow-none max-md:hover:bg-muted md:h-8 @md:w-auto @md:px-3"
            aria-label="New card"
            onClick={() => startNewCard()}
          >
            <Plus className="h-4 w-4" aria-hidden />
            <span className="hidden @md:inline">New card</span>
            <Kbd className="border-primary-foreground/30 bg-transparent text-primary-foreground/80">C</Kbd>
          </Button>
        )}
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
              <Tag className="h-4 w-4" aria-hidden />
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
        <DisplayMenu
          view={view}
          onView={setView}
          group={listGroup}
          onGroup={setListGroup}
          subtasks={showSubtasks}
          onSubtasks={setShowSubtasks}
          allCards={graphAll}
          onAllCards={setGraphAll}
        />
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
          goal={<WeekGoalButton key={shownWeek} boardId={boardId} columns={columns} week={shownWeek} onSaved={refresh} />}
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
          onOpen={viewOpenDue}
          undated={undatedCards}
          reminders={viewReminders}
        />
      ) : view === "graph" ? (
        <BoardGraph
          cards={graphCards}
          all={graphAll}
          onShowAll={showAllInGraph}
          loading={boardQuery.isLoading || (weekly && allCardsQuery.isLoading)}
          today={todayIn(new Date(), tz)}
          dueLabel={dueLabel}
          onOpenCard={viewOpenCard}
          onLink={canLink ? viewLink : undefined}
        />
      ) : view === "list" ? (
        <BoardList
          boardId={boardId}
          columns={shown}
          loading={boardQuery.isLoading}
          dueLabel={dueLabel}
          onOpenCard={viewOpenCard}
          onMove={viewMove}
          onDragStart={viewDragStart}
          onAddCard={pastWeek ? undefined : viewAddCard}
          menu={columnMenu}
          group={listGroup}
          today={todayIn(new Date(), tz)}
          onPeekCard={setPeekId}
          selected={selected}
          onToggleSelect={viewToggleSelect}
        />
      ) : (
        <BoardColumns
          className="mt-4"
          columns={shown}
          loading={boardQuery.isLoading}
          dueLabel={dueLabel}
          onOpenCard={viewOpenCard}
          onMove={viewMove}
          onDragStart={viewDragStart}
          onAddCard={pastWeek ? undefined : viewAddCard}
          menu={columnMenu}
          onPeekCard={setPeekId}
          selected={selected}
          onToggleSelect={viewToggleSelect}
          after={addColumn}
        />
      )}

      {board && <WeekRemindersOffer boardName={board.name} open={offerReminders} onClose={closeOffer} />}

      <CardPeek
        card={peekId ? (where(peekId)?.card ?? null) : null}
        due={peekId && where(peekId) ? dueLabel(where(peekId)!.card) : null}
        onOpen={(id) => {
          setPeekId(null);
          openCard(id);
        }}
        onClose={() => setPeekId(null)}
      />

      {/* Picked cards (Shift+click, x): one bar to move them all at once. */}
      {selected.size > 0 && (view === "board" || view === "list") && (
        <div
          role="toolbar"
          aria-label="Selected cards"
          className="fixed inset-x-0 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-40 mx-auto flex w-fit items-center gap-1 rounded-xl border border-border bg-popover p-1 pl-3 shadow-xl motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-2 md:bottom-6"
        >
          <span className="pr-1 font-mono text-xs tabular-nums">{selected.size} selected</span>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" className="h-11 gap-1.5 px-3 text-xs md:h-8" disabled={pastWeek}>
                Move to…
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="center" side="top" className="w-52">
              {columns.map((c) => (
                <DropdownMenuItem key={c.id} className="min-h-11 gap-2 md:min-h-8" onSelect={() => moveSelected(c.id)}>
                  <StatusIcon status={c.status} />
                  <span className="truncate">{c.name}</span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Clear the selection"
            title="Clear (Esc)"
            className="h-11 w-11 text-muted-foreground md:h-8 md:w-8"
            onClick={() => setSelected(new Set())}
          >
            <X className="h-4 w-4" aria-hidden />
          </Button>
        </div>
      )}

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
        columns={columns}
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
          if (keepOpen || card.parent_id) return;
          // One that lands out of view says where it went, once the sheet
          // has left and the board has it.
          window.setTimeout(() => {
            const at = document.querySelector(`[data-card-id="${card.id}"]`)?.getBoundingClientRect();
            if (at && at.top >= 0 && at.bottom <= window.innerHeight && at.left >= 0 && at.right <= window.innerWidth) return;
            const column = columns.find((c) => c.id === card.column_id)?.name;
            showToast(`Added “${card.title}”${column ? ` to ${column}` : ""}`, "success", {
              label: "Open",
              onClick: () => navigate(`/dashboard/kanban/${boardId}?card=${encodeURIComponent(card.id)}`, { state: { cardEntry: true, overBoard: true } }),
            });
          }, 700);
        }}
      />

      <ShortcutsDialog open={shortcutsOpen} onClose={closePanel} />

      <CardEditor
        key={`card-${editing?.id ?? "none"}-${again}`}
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
          navigate(`/dashboard/kanban/${target}?card=${encodeURIComponent(editing.id)}`, { state: { cardEntry: true, overBoard: true } });
        }}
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
