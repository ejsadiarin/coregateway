import type { OutboxItem } from "@/lib/outbox";
import { ordered, outboxKey } from "@/lib/outbox";
import type {
  KanbanBoard,
  KanbanCadence,
  KanbanCard,
  KanbanCardEdit,
  KanbanColumn,
  KanbanColumnEdit,
  KanbanSubtask,
  KanbanLabel,
  KanbanLabelEdit,
  KanbanLinkedCard,
  KanbanStatus,
} from "@/types/kanban";
import { moveCard } from "./drop";
import type { FeedNote } from "@/lib/kanban";
import { newId } from "@/lib/new-id";
import { weekPath, type KanbanWeek, type KanbanWeekEdit } from "@/lib/kanban-weeks";

// Kanban through the Outbox queue (ADR-0009, coreban ADR-0007): boards,
// columns, cards and labels are made with the ids the web picked, and their
// edits carry the device's time. A card waits for its column, a column for
// its board, so a board made offline opens with its default columns and can
// take cards before coreban has any of it (coregateway#97).

export const BOARDS_PATH = "/api/coreban/boards";
export const boardsKey = ["kanban", "boards"] as const;
export const boardKey = (boardId: string) => ["kanban", "board", boardId] as const;
export const archivedKey = (boardId: string) => [...boardKey(boardId), "archived"] as const;
export const labelsKey = (boardId: string) => [...boardKey(boardId), "labels"] as const;

export const DEFAULT_COLUMNS: { name: string; status: KanbanStatus }[] = [
  { name: "Todo", status: "todo" },
  { name: "Doing", status: "in_progress" },
  { name: "Done", status: "done" },
];

// What a queued kanban write shows beyond its request: the cache replay and
// the queue's previews use it.
export interface KanbanShows {
  board_id: string;
  board?: KanbanBoard;
  name?: string;
  column?: KanbanColumn;
  column_id?: string;
  card?: KanbanCard;
  card_id?: string;
  label?: KanbanLabel;
  label_id?: string;
  index?: number;
  on?: boolean;
  cadence?: KanbanCadence;
  // A default board edit: set (true) or cleared.
  default?: boolean;
  week?: string;
}

const at = (now: Date) => now.toISOString();

function write({
  account,
  recordId,
  kind,
  method,
  path,
  body,
  shows,
  after,
  now,
  seq,
}: {
  account: string;
  recordId: string;
  op: string;
  kind: OutboxItem["kind"];
  method: OutboxItem["method"];
  path: string;
  body?: unknown;
  shows: KanbanShows;
  after: string[];
  now: Date;
  seq: number;
}): OutboxItem {
  return {
    key: outboxKey(account, recordId),
    id: recordId,
    account,
    kind,
    method,
    path,
    body: body ?? {},
    shows,
    after,
    made_at: at(now),
    seq,
    state: "waiting",
    attempts: 0,
  };
}

// newKanbanBoard is a board just made here: Todo, Doing, Done with the ids
// the create takes to coreban.
export function newKanbanBoard(
  id: string,
  name: string,
  now: Date,
  columnIds: [string, string, string],
): KanbanBoard {
  const moment = at(now);
  return {
    id,
    name,
    created_at: moment,
    updated_at: moment,
    columns: DEFAULT_COLUMNS.map((c, i) => ({
      id: columnIds[i],
      name: c.name,
      status: c.status,
      position: i,
      cards: [],
    })),
  };
}

export function kanbanBoardCreateItem({
  account,
  board,
  now,
  seq,
}: {
  account: string;
  board: KanbanBoard;
  now: Date;
  seq: number;
}): OutboxItem {
  return write({
    account,
    recordId: board.id,
    op: "create",
    kind: "kanban-board",
    method: "POST",
    path: BOARDS_PATH,
    body: {
      id: board.id,
      name: board.name,
      edited_at: at(now),
      column_ids: board.columns?.map((c) => c.id) ?? [],
    },
    shows: { board_id: board.id, board, name: board.name },
    after: [],
    now,
    seq,
  });
}

export function kanbanBoardTitleItem({
  account,
  boardId,
  name,
  now,
  seq,
}: {
  account: string;
  boardId: string;
  name: string;
  now: Date;
  seq: number;
}): OutboxItem {
  return write({
    account,
    recordId: `${boardId}:title:${seq}:${newId()}`,
    op: "title",
    kind: "kanban-board-title",
    method: "PATCH",
    path: `${BOARDS_PATH}/${boardId}`,
    body: { name, edited_at: at(now) },
    shows: { board_id: boardId, name },
    after: [boardId],
    now,
    seq,
  });
}

// kanbanBoardDefaultItem makes a board the owner's default (on), taking it
// off any other, or clears it.
export function kanbanBoardDefaultItem({
  account,
  boardId,
  on,
  now,
  seq,
}: {
  account: string;
  boardId: string;
  on: boolean;
  now: Date;
  seq: number;
}): OutboxItem {
  return write({
    account,
    recordId: `${boardId}:default:${seq}:${newId()}`,
    op: "default",
    kind: "kanban-board-default",
    method: "PATCH",
    path: `${BOARDS_PATH}/${boardId}`,
    body: { default: on, edited_at: at(now) },
    shows: { board_id: boardId, default: on },
    after: [boardId],
    now,
    seq,
  });
}

// kanbanBoardCadenceItem runs a board continuously or week by week.
export function kanbanBoardCadenceItem({
  account,
  boardId,
  cadence,
  now,
  seq,
}: {
  account: string;
  boardId: string;
  cadence: KanbanCadence;
  now: Date;
  seq: number;
}): OutboxItem {
  return write({
    account,
    recordId: `${boardId}:cadence:${seq}:${newId()}`,
    op: "cadence",
    kind: "kanban-board-cadence",
    method: "PATCH",
    path: `${BOARDS_PATH}/${boardId}`,
    body: { cadence, edited_at: at(now) },
    shows: { board_id: boardId, cadence },
    after: [boardId],
    now,
    seq,
  });
}

// kanbanWeekEditItem sets or clears a week's goal or retro note.
export function kanbanWeekEditItem({
  account,
  boardId,
  week,
  edit,
  now,
  seq,
}: {
  account: string;
  boardId: string;
  week: string;
  edit: KanbanWeekEdit;
  now: Date;
  seq: number;
}): OutboxItem {
  return write({
    account,
    recordId: `${boardId}:week:${week}:${seq}:${newId()}`,
    op: "week-edit",
    kind: "kanban-week-edit",
    method: "PATCH",
    path: weekPath(boardId, week),
    body: { ...edit, edited_at: at(now) },
    shows: { board_id: boardId, week },
    after: [boardId],
    now,
    seq,
  });
}

// withQueuedWeek is a week's goal and retro note as the queue will leave
// them; blank clears, as coreban does.
export function withQueuedWeek<T extends KanbanWeek>(
  week: T | undefined,
  items: OutboxItem[],
  boardId: string,
  monday: string,
): T | undefined {
  const writes = ordered(items).filter((i) => {
    const shows = i.shows as KanbanShows | undefined;
    return i.kind === "kanban-week-edit" && shows?.board_id === boardId && shows.week === monday && applies(i);
  });
  if (writes.length === 0) return week;
  const next = { ...(week ?? { week: monday, goal: null, retro: null }) } as T;
  const text = (s: string | null | undefined) => (s && s.trim() ? s.trim() : null);
  for (const item of writes) {
    const edit = item.body as KanbanWeekEdit;
    if (edit.goal !== undefined) next.goal = text(edit.goal);
    if (edit.retro !== undefined) next.retro = text(edit.retro);
  }
  return next;
}

export function kanbanBoardDeleteItem({
  account,
  boardId,
  now,
  seq,
}: {
  account: string;
  boardId: string;
  now: Date;
  seq: number;
}): OutboxItem {
  return write({
    account,
    recordId: `${boardId}:delete:${seq}:${newId()}`,
    op: "delete",
    kind: "kanban-board-delete",
    method: "DELETE",
    path: `${BOARDS_PATH}/${boardId}`,
    shows: { board_id: boardId },
    after: [boardId],
    now,
    seq,
  });
}

export function kanbanColumnCreateItem({
  account,
  boardId,
  column,
  now,
  seq,
}: {
  account: string;
  boardId: string;
  column: KanbanColumn;
  now: Date;
  seq: number;
}): OutboxItem {
  return write({
    account,
    recordId: column.id,
    op: "create",
    kind: "kanban-column",
    method: "POST",
    path: `${BOARDS_PATH}/${boardId}/columns`,
    body: {
      id: column.id,
      name: column.name,
      status: column.status,
      edited_at: at(now),
    },
    shows: { board_id: boardId, column_id: column.id, column },
    after: [boardId],
    now,
    seq,
  });
}

export function kanbanColumnEditItem({
  account,
  boardId,
  column,
  edit,
  now,
  seq,
}: {
  account: string;
  boardId: string;
  column: KanbanColumn;
  edit: KanbanColumnEdit;
  now: Date;
  seq: number;
}): OutboxItem {
  return write({
    account,
    recordId: `${column.id}:edit:${seq}:${newId()}`,
    op: "edit",
    kind: "kanban-column-edit",
    method: "PATCH",
    path: `${BOARDS_PATH}/${boardId}/columns/${column.id}`,
    body: { ...edit, edited_at: at(now) },
    shows: { board_id: boardId, column_id: column.id, column },
    after: [column.id, boardId],
    now,
    seq,
  });
}

export function kanbanColumnMoveItem({
  account,
  boardId,
  columnId,
  index,
  now,
  seq,
}: {
  account: string;
  boardId: string;
  columnId: string;
  index: number;
  now: Date;
  seq: number;
}): OutboxItem {
  return write({
    account,
    recordId: `${columnId}:move:${seq}:${newId()}`,
    op: "move",
    kind: "kanban-column-move",
    method: "POST",
    path: `${BOARDS_PATH}/${boardId}/columns/${columnId}/move`,
    body: { index, edited_at: at(now) },
    shows: { board_id: boardId, column_id: columnId, index },
    after: [columnId, boardId],
    now,
    seq,
  });
}

export function kanbanColumnDeleteItem({
  account,
  boardId,
  columnId,
  now,
  seq,
}: {
  account: string;
  boardId: string;
  columnId: string;
  now: Date;
  seq: number;
}): OutboxItem {
  return write({
    account,
    recordId: `${columnId}:delete:${seq}:${newId()}`,
    op: "delete",
    kind: "kanban-column-delete",
    method: "DELETE",
    path: `${BOARDS_PATH}/${boardId}/columns/${columnId}`,
    shows: { board_id: boardId, column_id: columnId },
    after: [columnId, boardId],
    now,
    seq,
  });
}

export function kanbanCardCreateItem({
  account,
  boardId,
  card,
  note,
  now,
  seq,
}: {
  account: string;
  boardId: string;
  card: KanbanCard;
  note?: FeedNote;
  now: Date;
  seq: number;
}): OutboxItem {
  return write({
    account,
    recordId: card.id,
    op: "create",
    kind: "kanban-card",
    method: "POST",
    path: `${BOARDS_PATH}/${boardId}/cards`,
    body: {
      id: card.id,
      column_id: card.column_id,
      title: card.title,
      ...(note && { note }),
      // A weekly board's card is planned as made: into its week, or the
      // Backlog (null).
      ...(card.week !== undefined && { week: card.week }),
      ...(card.parent_id && { parent_id: card.parent_id }),
      edited_at: at(now),
    },
    shows: { board_id: boardId, card_id: card.id, column_id: card.column_id, card },
    // A card waits for its column (and the board that column waits for),
    // for a note it links by id ("new" is a note made with it), and for
    // the card it is a subtask of.
    after: [
      card.column_id,
      boardId,
      ...(note && note !== "new" ? [note] : []),
      ...(card.parent_id ? [card.parent_id] : []),
    ],
    now,
    seq,
  });
}

export function kanbanCardEditItem({
  account,
  boardId,
  card,
  edit,
  now,
  seq,
}: {
  account: string;
  boardId: string;
  card: KanbanCard;
  edit: KanbanCardEdit;
  now: Date;
  seq: number;
}): OutboxItem {
  return write({
    account,
    recordId: `${card.id}:edit:${seq}:${newId()}`,
    op: "edit",
    kind: "kanban-card-edit",
    method: "PATCH",
    path: `${BOARDS_PATH}/${boardId}/cards/${card.id}`,
    body: { ...edit, edited_at: at(now) },
    shows: { board_id: boardId, card_id: card.id, card },
    after: [card.id, boardId, ...(edit.parent_id ? [edit.parent_id] : [])],
    now,
    seq,
  });
}

export function kanbanCardMoveItem({
  account,
  boardId,
  cardId,
  columnId,
  index,
  now,
  seq,
}: {
  account: string;
  boardId: string;
  cardId: string;
  columnId: string;
  index: number;
  now: Date;
  seq: number;
}): OutboxItem {
  return write({
    account,
    recordId: `${cardId}:move:${seq}:${newId()}`,
    op: "move",
    kind: "kanban-card-move",
    method: "POST",
    path: `${BOARDS_PATH}/${boardId}/cards/${cardId}/move`,
    body: { column_id: columnId, index, edited_at: at(now) },
    shows: { board_id: boardId, card_id: cardId, column_id: columnId, index },
    after: [cardId, columnId, boardId],
    now,
    seq,
  });
}

// kanbanCardTransferItem moves a card, with its subtasks, to another board
// (coreban#74). It shows on the board it leaves as a delete does.
export function kanbanCardTransferItem({
  account,
  boardId,
  card,
  target,
  now,
  seq,
}: {
  account: string;
  boardId: string;
  card: KanbanCard;
  target: string;
  now: Date;
  seq: number;
}): OutboxItem {
  return write({
    account,
    recordId: `${card.id}:transfer:${seq}:${newId()}`,
    op: "transfer",
    kind: "kanban-card-transfer",
    method: "POST",
    path: `${BOARDS_PATH}/${boardId}/cards/${card.id}/transfer`,
    body: { board_id: target, edited_at: at(now) },
    shows: { board_id: boardId, card_id: card.id, card },
    // It waits for the card, and for the board it goes to if that is new.
    after: [card.id, boardId, target],
    now,
    seq,
  });
}

export function kanbanCardDeleteItem({
  account,
  boardId,
  cardId,
  now,
  seq,
}: {
  account: string;
  boardId: string;
  cardId: string;
  now: Date;
  seq: number;
}): OutboxItem {
  return write({
    account,
    recordId: `${cardId}:delete:${seq}:${newId()}`,
    op: "delete",
    kind: "kanban-card-delete",
    method: "DELETE",
    path: `${BOARDS_PATH}/${boardId}/cards/${cardId}`,
    shows: { board_id: boardId, card_id: cardId },
    after: [cardId, boardId],
    now,
    seq,
  });
}

export function kanbanLabelCreateItem({
  account,
  boardId,
  label,
  now,
  seq,
}: {
  account: string;
  boardId: string;
  label: KanbanLabel;
  now: Date;
  seq: number;
}): OutboxItem {
  const item = write({
    account,
    recordId: label.id,
    op: "create",
    kind: "kanban-label",
    method: "POST",
    path: `${BOARDS_PATH}/${boardId}/labels`,
    body: { id: label.id, name: label.name, edited_at: at(now) },
    shows: { board_id: boardId, label_id: label.id, label },
    after: [boardId],
    now,
    seq,
  });
  // coreban may answer with a label of the same name already on the board
  // (coreban#42); only a tab re-points the writes waiting on it, so the
  // service worker leaves the create (and so what waits on it) alone.
  return { ...item, tab_only: true };
}

export function kanbanLabelEditItem({
  account,
  boardId,
  label,
  edit,
  now,
  seq,
}: {
  account: string;
  boardId: string;
  label: KanbanLabel;
  edit: KanbanLabelEdit;
  now: Date;
  seq: number;
}): OutboxItem {
  return write({
    account,
    recordId: `${label.id}:edit:${seq}:${newId()}`,
    op: "edit",
    kind: "kanban-label-edit",
    method: "PATCH",
    path: `${BOARDS_PATH}/${boardId}/labels/${label.id}`,
    body: { ...edit, edited_at: at(now) },
    shows: { board_id: boardId, label_id: label.id, label: { ...label, ...edit } },
    after: [label.id, boardId],
    now,
    seq,
  });
}

export function kanbanLabelDeleteItem({
  account,
  boardId,
  labelId,
  now,
  seq,
}: {
  account: string;
  boardId: string;
  labelId: string;
  now: Date;
  seq: number;
}): OutboxItem {
  return write({
    account,
    recordId: `${labelId}:delete:${seq}:${newId()}`,
    op: "delete",
    kind: "kanban-label-delete",
    method: "DELETE",
    path: `${BOARDS_PATH}/${boardId}/labels/${labelId}`,
    shows: { board_id: boardId, label_id: labelId },
    after: [labelId, boardId],
    now,
    seq,
  });
}

export function kanbanCardLabelItem({
  account,
  boardId,
  cardId,
  label,
  on,
  now,
  seq,
}: {
  account: string;
  boardId: string;
  cardId: string;
  label: KanbanLabel;
  on: boolean;
  now: Date;
  seq: number;
}): OutboxItem {
  return write({
    account,
    recordId: `${cardId}:label:${label.id}:${seq}:${newId()}`,
    op: on ? "apply" : "remove",
    kind: "kanban-card-label",
    method: on ? "PUT" : "DELETE",
    path: `${BOARDS_PATH}/${boardId}/cards/${cardId}/labels/${label.id}`,
    body: { edited_at: at(now) },
    shows: { board_id: boardId, card_id: cardId, label_id: label.id, label, on },
    after: [cardId, label.id, boardId],
    now,
    seq,
  });
}

// kanbanCardBlockerItem makes cardId wait for blocker, or no longer
// (coreban#77).
export function kanbanCardBlockerItem({
  account,
  boardId,
  cardId,
  blocker,
  on,
  now,
  seq,
}: {
  account: string;
  boardId: string;
  cardId: string;
  blocker: KanbanCard;
  on: boolean;
  now: Date;
  seq: number;
}): OutboxItem {
  return write({
    account,
    recordId: `${cardId}:blocker:${blocker.id}:${seq}:${newId()}`,
    op: on ? "block" : "unblock",
    kind: "kanban-card-blocker",
    method: on ? "PUT" : "DELETE",
    path: `${BOARDS_PATH}/${boardId}/cards/${cardId}/blockers/${blocker.id}`,
    body: { edited_at: at(now) },
    // card is the blocker: what the queue's list names.
    shows: { board_id: boardId, card_id: cardId, card: blocker, on },
    after: [cardId, blocker.id, boardId],
    now,
    seq,
  });
}

// applies says whether a queued write still shapes the view: a refused
// edit or move did not happen, and is only kept in the queue for a copy. A
// delete that found the record gone (404) still removes it; it is gone
// either way.
const applies = (i: OutboxItem) => i.state !== "refused" || (i.status === 404 && i.kind.endsWith("delete"));
const creates = (i: OutboxItem) => i.kind === "kanban-board" || i.kind === "kanban-column" || i.kind === "kanban-card" || i.kind === "kanban-label";

const cloneBoard = (b: KanbanBoard): KanbanBoard => ({
  ...b,
  columns: (b.columns ?? []).map((c) => ({ ...c, cards: (c.cards ?? []).map((k) => ({ ...k, labels: [...k.labels] })) })),
});

// withQueuedBoards lists coreban's boards with the queued creates, renames
// and deletes applied.
export function withQueuedBoards(boards: KanbanBoard[] | undefined, items: OutboxItem[]): KanbanBoard[] | undefined {
  const writes = ordered(items).filter(
    (i) =>
      (i.kind === "kanban-board" ||
        i.kind === "kanban-board-title" ||
        i.kind === "kanban-board-cadence" ||
        i.kind === "kanban-board-default" ||
        i.kind === "kanban-board-delete") &&
      (i.kind === "kanban-board" || applies(i)),
  );
  if (writes.length === 0) return boards;
  const list = (boards ?? []).map((b) => ({ ...b }));
  for (const item of writes) {
    const shows = item.shows as KanbanShows | undefined;
    if (!shows?.board_id) continue;
    if (item.kind === "kanban-board") {
      const board = shows.board;
      if (board && !list.some((b) => b.id === board.id)) {
        list.push({ id: board.id, name: board.name, created_at: board.created_at, updated_at: board.updated_at });
      }
    } else if (item.kind === "kanban-board-title") {
      const board = list.find((b) => b.id === shows.board_id);
      if (board) board.name = shows.name ?? board.name;
    } else if (item.kind === "kanban-board-cadence") {
      const board = list.find((b) => b.id === shows.board_id);
      if (board) board.cadence = shows.cadence ?? board.cadence;
    } else if (item.kind === "kanban-board-default") {
      // Setting one takes the default off the rest, as coreban does.
      for (const b of list) {
        if (b.id === shows.board_id) b.default = !!shows.default;
        else if (shows.default) b.default = false;
      }
    } else {
      const at = list.findIndex((b) => b.id === shows.board_id);
      if (at !== -1) list.splice(at, 1);
    }
  }
  return list;
}

// withQueuedBoard is the board as the queue will leave it: a board made
// offline comes from its create, then every queued column, card and label
// write applies in order.
export function withQueuedBoard(
  board: KanbanBoard | undefined,
  items: OutboxItem[],
  boardId: string,
): KanbanBoard | undefined {
  const writes = ordered(items).filter((i) => {
    const shows = i.shows as KanbanShows | undefined;
    // Making another board the default takes it off this one.
    if (i.kind === "kanban-board-default" && shows?.default && applies(i)) return true;
    return i.kind.startsWith("kanban-") && shows?.board_id === boardId && (creates(i) || applies(i));
  });
  const created = writes.find((i) => i.kind === "kanban-board")?.shows as KanbanShows | undefined;
  const base = board ?? created?.board;
  if (!base) return undefined;
  if (writes.length === 0) return base;
  const next = cloneBoard(base);

  const firstColumn = () => next.columns?.[0];
  const place = (card: KanbanCard, columnId: string, index?: number) => {
    const to = next.columns?.find((c) => c.id === columnId);
    if (!to) {
      // Its column is gone: the board's first column, at the bottom.
      const first = firstColumn();
      if (!first) return;
      first.cards = [...(first.cards ?? []), { ...card, column_id: first.id, status: first.status, column_gone: true }];
      return;
    }
    const others = (to.cards ?? []).filter((k) => k.id !== card.id);
    const slot = Math.max(0, Math.min(index ?? others.length, others.length));
    to.cards = [
      ...others.slice(0, slot),
      { ...card, column_id: to.id, status: to.status, column_gone: false },
      ...others.slice(slot),
    ];
  };

  for (const item of writes) {
    const shows = item.shows as KanbanShows;
    if (item.kind === "kanban-board-title") {
      if (shows.name) next.name = shows.name;
      continue;
    }
    if (item.kind === "kanban-board-cadence") {
      if (shows.cadence) next.cadence = shows.cadence;
      continue;
    }
    if (item.kind === "kanban-board-default") {
      next.default = shows.board_id === boardId ? !!shows.default : false;
      continue;
    }
    if (item.kind === "kanban-column") {
      const column = shows.column;
      if (column && !next.columns?.some((c) => c.id === column.id)) {
        next.columns = [...(next.columns ?? []), { ...column, cards: [] }];
      }
    } else if (item.kind === "kanban-column-edit") {
      // Only what the edit changed: the rest (its place, a newer edit made
      // elsewhere) stays as the board has it.
      const edit = item.body as KanbanColumnEdit;
      next.columns = next.columns?.map((c) =>
        c.id === shows.column_id
          ? { ...c, ...(edit.name !== undefined && { name: edit.name }), ...(edit.status !== undefined && { status: edit.status }) }
          : c,
      );
    } else if (item.kind === "kanban-column-move") {
      const id = shows.column_id;
      const index = shows.index ?? 0;
      if (id && next.columns) {
        const from = next.columns.findIndex((c) => c.id === id);
        if (from !== -1) {
          const [column] = next.columns.splice(from, 1);
          const slot = Math.max(0, Math.min(index, next.columns.length));
          // The midpoint between the new neighbours, as coreban places it;
          // equal positions fall back to id at the end.
          const left = next.columns[slot - 1]?.position;
          const right = next.columns[slot]?.position;
          column.position =
            left === undefined && right === undefined
              ? 0
              : left === undefined
                ? right! - 1
                : right === undefined
                  ? left + 1
                  : (left + right) / 2;
          next.columns.splice(slot, 0, column);
        }
      }
    } else if (item.kind === "kanban-column-delete") {
      next.columns = next.columns?.filter((c) => c.id !== shows.column_id);
    } else if (item.kind === "kanban-card") {
      if (shows.card) {
        place(shows.card, shows.card.column_id);
        if (shows.card.parent_id) next.columns = linkSubtask(next.columns, shows.card, shows.card.parent_id);
      }
    } else if (item.kind === "kanban-card-edit") {
      const card = shows.card;
      if (!card) continue;
      const edit = item.body as KanbanCardEdit;
      if (edit.parent_id !== undefined) next.columns = linkSubtask(next.columns, card, edit.parent_id);
      const existing = next.columns?.flatMap((c) => c.cards ?? []).find((k) => k.id === card.id);
      if (!existing) {
        // Only a restore, or a plan into the week shown, brings a card on:
        // one archived or deleted elsewhere stays off the board while a
        // mere edit to it waits.
        if (edit.archived === false) place({ ...card, archived_at: null }, card.column_id);
        else if (edit.week !== undefined && edit.week !== null && edit.week === next.week) place(card, card.column_id);
        continue;
      }
      if (edit.archived === true) {
        next.columns = next.columns?.map((c) => ({ ...c, cards: (c.cards ?? []).filter((k) => k.id !== card.id) }));
      } else {
        // Only the fields the edit changed, in the card's place: its labels
        // and any newer edit made elsewhere stay as the board has them.
        const changed: Partial<KanbanCard> = {
          ...(edit.title !== undefined && { title: edit.title }),
          ...(edit.description !== undefined && { description: edit.description }),
          ...(edit.due !== undefined && { due: edit.due }),
          ...(edit.week !== undefined && { week: edit.week }),
        };
        next.columns = next.columns?.map((c) => ({
          ...c,
          cards: (c.cards ?? []).map((k) => (k.id === card.id ? { ...k, ...changed } : k)),
        }));
      }
    } else if (item.kind === "kanban-card-move") {
      const found = next.columns?.flatMap((c) => c.cards ?? []).find((k) => k.id === shows.card_id);
      if (!found || !shows.column_id) continue;
      if (next.columns?.some((c) => c.id === shows.column_id)) {
        next.columns = moveCard(next.columns, shows.card_id!, shows.column_id, shows.index ?? 0);
      } else {
        next.columns = next.columns?.map((c) => ({ ...c, cards: (c.cards ?? []).filter((k) => k.id !== found.id) }));
        const first = firstColumn();
        if (first) {
          first.cards = [...(first.cards ?? []), { ...found, column_id: first.id, status: first.status, column_gone: true }];
        }
      }
    } else if (item.kind === "kanban-card-delete") {
      next.columns = next.columns?.map((c) => ({ ...c, cards: (c.cards ?? []).filter((k) => k.id !== shows.card_id) }));
    } else if (item.kind === "kanban-card-transfer") {
      // The card leaves, and every card of this board under it goes too.
      const all = next.columns?.flatMap((c) => c.cards ?? []) ?? [];
      const gone = new Set([shows.card_id]);
      for (let grew = true; grew; ) {
        grew = false;
        for (const k of all) {
          if (!gone.has(k.id) && k.parent_id && gone.has(k.parent_id)) {
            gone.add(k.id);
            grew = true;
          }
        }
      }
      next.columns = next.columns?.map((c) => ({
        ...c,
        cards: (c.cards ?? [])
          .filter((k) => !gone.has(k.id))
          .map((k) => (k.subtasks?.some((s) => gone.has(s.id)) ? { ...k, subtasks: k.subtasks.filter((s) => !gone.has(s.id)) } : k)),
      }));
    } else if (item.kind === "kanban-label-delete") {
      const id = shows.label_id;
      next.columns = next.columns?.map((c) => ({
        ...c,
        cards: (c.cards ?? []).map((k) => ({ ...k, labels: k.labels.filter((l) => l.id !== id) })),
      }));
    } else if (item.kind === "kanban-label-edit") {
      const label = shows.label;
      if (!label) continue;
      next.columns = next.columns?.map((c) => ({
        ...c,
        cards: (c.cards ?? []).map((k) => ({
          ...k,
          labels: k.labels.map((l) => (l.id === label.id ? label : l)),
        })),
      }));
    } else if (item.kind === "kanban-card-label") {
      const label = shows.label;
      if (!label) continue;
      next.columns = next.columns?.map((c) => ({
        ...c,
        cards: (c.cards ?? []).map((k) => {
          if (k.id !== shows.card_id) return k;
          const labels = shows.on
            ? [...k.labels.filter((l) => l.id !== label.id), label]
            : k.labels.filter((l) => l.id !== label.id);
          return { ...k, labels };
        }),
      }));
    } else if (item.kind === "kanban-card-blocker") {
      const blocker = shows.card;
      if (!blocker || !shows.card_id) continue;
      next.columns = linkBlocker(next.columns, shows.card_id, blocker, !!shows.on);
    }
  }
  next.columns?.sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
  next.columns = syncBlocks(syncSubtasks(next.columns));
  // A weekly board shows one week: a card queued into another week, or the
  // Backlog, leaves it (coreban ADR-0008).
  if (next.cadence === "weekly" && next.week) {
    next.columns = next.columns?.map((c) => ({
      ...c,
      cards: (c.cards ?? []).filter((k) => k.week === undefined || k.week === next.week),
    }));
  }
  return next;
}

// linkSubtask puts card under parentId (null: under none) on the board's
// cards, as coreban#72 will: it leaves any parent's subtasks, at any depth
// of a card's tree (coreban#73), and joins its new parent's, and names
// that parent.
function linkSubtask(
  columns: KanbanColumn[] | undefined,
  card: KanbanCard,
  parentId: string | null,
): KanbanColumn[] | undefined {
  const all = columns?.flatMap((c) => c.cards ?? []) ?? [];
  const parent = parentId ? all.find((k) => k.id === parentId) : undefined;
  // The card's own subtasks go with it.
  const moved: KanbanSubtask = (() => {
    for (const k of all) {
      const found = findSubtask(k.subtasks, card.id);
      if (found) return found;
    }
    const own = all.find((k) => k.id === card.id);
    return { id: card.id, title: card.title, status: card.status, column_id: card.column_id, subtasks: own?.subtasks };
  })();
  const place = (subs: KanbanSubtask[] | undefined, at: string): KanbanSubtask[] | undefined => {
    const rest: KanbanSubtask[] = (subs ?? [])
      .filter((s) => s.id !== card.id)
      .map((s) => ({ ...s, subtasks: place(s.subtasks, s.id) }));
    if (at === parentId) rest.push(moved);
    return rest.length ? rest : undefined;
  };
  return columns?.map((c) => ({
    ...c,
    cards: (c.cards ?? []).map((k) => {
      const next = { ...k, subtasks: place(k.subtasks, k.id) };
      if (k.id === card.id) {
        next.parent_id = parentId;
        next.parent = parentId ? { id: parentId, title: parent?.title ?? k.parent?.title ?? "" } : undefined;
      }
      return next;
    }),
  }));
}

// linkBlocker adds or takes off one block at both of its ends.
function linkBlocker(
  columns: KanbanColumn[] | undefined,
  cardId: string,
  blocker: KanbanCard,
  on: boolean,
): KanbanColumn[] | undefined {
  const waiting = columns?.flatMap((c) => c.cards ?? []).find((k) => k.id === cardId);
  const ref = (k: KanbanCard): KanbanLinkedCard => ({ id: k.id, title: k.title, status: k.status, archived: !!k.archived_at });
  const set = (list: KanbanLinkedCard[] | undefined, k: KanbanLinkedCard) => {
    const rest = (list ?? []).filter((x) => x.id !== k.id);
    return on ? [...rest, k] : rest;
  };
  return columns?.map((c) => ({
    ...c,
    cards: (c.cards ?? []).map((k) => {
      if (k.id === cardId) return { ...k, blocked_by: set(k.blocked_by, ref(blocker)) };
      if (k.id === blocker.id && waiting) return { ...k, blocks: set(k.blocks, ref(waiting)) };
      return k;
    }),
  }));
}

// syncBlocks shows the cards at the other end of each block as the board has
// them after queued edits and moves; one not on the board as coreban last
// said.
function syncBlocks(columns: KanbanColumn[] | undefined): KanbanColumn[] | undefined {
  if (!columns?.some((c) => c.cards?.some((k) => k.blocked_by?.length || k.blocks?.length))) return columns;
  const cards = new Map(columns.flatMap((c) => c.cards ?? []).map((k) => [k.id, k]));
  const sync = (list: KanbanLinkedCard[] | undefined) =>
    list?.map((l) => {
      const on = cards.get(l.id);
      return on ? { ...l, title: on.title, status: on.status } : l;
    });
  return columns.map((c) => ({
    ...c,
    cards: (c.cards ?? []).map((k) =>
      k.blocked_by?.length || k.blocks?.length ? { ...k, blocked_by: sync(k.blocked_by), blocks: sync(k.blocks) } : k,
    ),
  }));
}

function findSubtask(subs: KanbanSubtask[] | undefined, id: string): KanbanSubtask | undefined {
  for (const s of subs ?? []) {
    if (s.id === id) return s;
    const deeper = findSubtask(s.subtasks, id);
    if (deeper) return deeper;
  }
  return undefined;
}

// syncSubtasks shows each subtask on the board as the board has it, after
// queued edits and moves, at every depth: its title, column and status.
// One not on the board (in another week, or archived) shows as coreban
// last said.
function syncSubtasks(columns: KanbanColumn[] | undefined): KanbanColumn[] | undefined {
  if (!columns?.some((c) => c.cards?.some((k) => k.subtasks?.length))) return columns;
  const cards = new Map(columns.flatMap((c) => c.cards ?? []).map((k) => [k.id, k]));
  const sync = (subs: KanbanSubtask[] | undefined): KanbanSubtask[] | undefined =>
    subs?.map((s) => {
      const on = cards.get(s.id);
      return {
        ...s,
        ...(on && { title: on.title, status: on.status, column_id: on.column_id }),
        subtasks: sync(s.subtasks),
      };
    });
  return columns.map((c) => ({
    ...c,
    cards: (c.cards ?? []).map((k) => (k.subtasks?.length ? { ...k, subtasks: sync(k.subtasks) } : k)),
  }));
}

// withQueuedBacklog is a weekly board's Backlog as the queue will leave it:
// cards made into it or planned out to it join it, cards planned into a
// week, archived or deleted leave it.
export function withQueuedBacklog(
  cards: KanbanCard[] | undefined,
  items: OutboxItem[],
  boardId: string,
): KanbanCard[] | undefined {
  const writes = ordered(items).filter((i) => {
    const shows = i.shows as KanbanShows | undefined;
    return (
      shows?.board_id === boardId &&
      (i.kind === "kanban-card" ||
        i.kind === "kanban-card-edit" ||
        i.kind === "kanban-card-delete" ||
        i.kind === "kanban-card-transfer") &&
      (creates(i) || applies(i))
    );
  });
  if (writes.length === 0) return cards;
  let list = [...(cards ?? [])];
  for (const item of writes) {
    const shows = item.shows as KanbanShows;
    if (item.kind === "kanban-card-delete" || item.kind === "kanban-card-transfer") {
      list = list.filter((k) => k.id !== shows.card_id);
      continue;
    }
    const card = shows.card;
    if (!card) continue;
    const there = list.find((k) => k.id === card.id);
    const edit = item.kind === "kanban-card-edit" ? (item.body as KanbanCardEdit) : undefined;
    const inBacklog = edit?.week !== undefined ? edit.week === null : there ? true : card.week === null;
    if (card.archived_at || !inBacklog) {
      list = list.filter((k) => k.id !== card.id);
    } else if (there) {
      list = list.map((k) => (k.id === card.id ? { ...k, ...card, labels: k.labels } : k));
    } else {
      list = [...list, { ...card, week: null }];
    }
  }
  return list;
}

// withQueuedArchived applies archive, restore and delete writes to the
// archived list.
export function withQueuedArchived(
  cards: KanbanCard[] | undefined,
  items: OutboxItem[],
  boardId: string,
): KanbanCard[] | undefined {
  const writes = ordered(items).filter((i) => {
    const shows = i.shows as KanbanShows | undefined;
    return (
      shows?.board_id === boardId &&
      (i.kind === "kanban-card-edit" || i.kind === "kanban-card-delete") &&
      applies(i)
    );
  });
  if (writes.length === 0) return cards;
  let list = [...(cards ?? [])];
  for (const item of writes) {
    const shows = item.shows as KanbanShows;
    if (item.kind === "kanban-card-delete") {
      list = list.filter((k) => k.id !== shows.card_id);
      continue;
    }
    const card = shows.card;
    if (!card) continue;
    if (card.archived_at) {
      list = [card, ...list.filter((k) => k.id !== card.id)];
    } else {
      list = list.filter((k) => k.id !== card.id);
    }
  }
  return list;
}

// withQueuedLabels applies label creates, renames and deletes.
// repointLabelWrites points queued card-label writes and label edits at the
// label coreban matched by name, in place of the id the web picked
// (coregateway#42).
export function repointLabelWrites(items: OutboxItem[], oldId: string, newId: string): OutboxItem[] {
  return items
    .filter(
      (i) =>
        (i.kind === "kanban-card-label" || i.kind === "kanban-label-edit" || i.kind === "kanban-label-delete") &&
        (i.shows as KanbanShows | undefined)?.label_id === oldId,
    )
    .map((i) => {
      const shows = i.shows as KanbanShows;
      return {
        ...i,
        path: i.path.replace(/[^/]+$/, newId),
        shows: { ...shows, label_id: newId, ...(shows.label && { label: { ...shows.label, id: newId } }) },
        after: i.after.filter((a) => a !== oldId),
      };
    });
}

export function withQueuedLabels(
  labels: KanbanLabel[] | undefined,
  items: OutboxItem[],
  boardId: string,
): KanbanLabel[] | undefined {
  const writes = ordered(items).filter((i) => {
    const shows = i.shows as KanbanShows | undefined;
    return (
      shows?.board_id === boardId &&
      (i.kind === "kanban-label" || i.kind === "kanban-label-edit" || i.kind === "kanban-label-delete") &&
      (i.kind === "kanban-label" || applies(i))
    );
  });
  if (writes.length === 0) return labels;
  let list = [...(labels ?? [])];
  for (const item of writes) {
    const shows = item.shows as KanbanShows;
    if (item.kind === "kanban-label") {
      if (shows.label && !list.some((l) => l.id === shows.label!.id)) list.push(shows.label);
    } else if (item.kind === "kanban-label-edit") {
      if (shows.label) list = list.map((l) => (l.id === shows.label!.id ? shows.label! : l));
    } else {
      list = list.filter((l) => l.id !== shows.label_id);
    }
  }
  return list;
}
