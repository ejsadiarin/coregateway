import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { createStore, del, entries, get, promisifyRequest, set, setMany } from "idb-keyval";
import { useAuth } from "@/contexts/auth-context";
import { apiBaseUrl, fetchIncome } from "@/lib/api";
import { appendNote, feedKey, isFeedData, removeNote, replaceNote, type FeedData } from "@/lib/feed";
import { deleteBudgetNote, syncBudgetNotes, syncRecordOf } from "@/lib/budget-sync";
import { newId } from "@/lib/new-id";
import {
  type OutboxItem,
  forAccount,
  ordered,
  outcomeOf,
  partsOf,
  primary,
  DELETED_ELSEWHERE,
  refusalReason,
  sameItem,
  undoOfCreate,
  sendable,
  unreachable,
  withFailure,
} from "@/lib/outbox";
import { journalKeys, type JournalFull, type JournalShows, type JournalWritten } from "@/lib/journal";
import { announceBoardSaved, boardKey, boardOf } from "@/lib/outbox-boards";
import type { BoardSaveBody } from "@/pages/dashboard/draw/scene-merge";
import { saveBoardMerging } from "@/lib/board-save";
import type { Board } from "@/types/draw";
import { budgetKeys, invalidateMoneyReads } from "@/hooks/use-budget";
import { entryOf, type Entry, type LedgerKind } from "@/lib/ledger";
import type { Expense, Income, Tag } from "@/types/api";
import type { KanbanBoard, KanbanCard, KanbanColumn, KanbanLabel } from "@/types/kanban";
import { repointLabelWrites } from "@/pages/dashboard/kanban/kanban-outbox";
import { messagesKey } from "@/lib/messages";
import { questKeys } from "@/lib/quests";
import type { Quest } from "@/types/quest";
import { thisWeekKey } from "@/lib/kanban-weeks";
import { waitingRecordNotes } from "@/lib/outbox-records";
import {
  madeIncomeId,
  undoOfSharePaid,
  untickPending,
  withIncomeId,
  type SharePaidShows,
} from "@/lib/outbox-shares";
import { nextSeq } from "@/lib/outbox-notes";
import { repointTagWrites, type EditShows } from "@/lib/outbox-edits";
import { ATTACHMENTS_PATH, type FileIO, refusedFile, sendFiles, withoutReasons } from "@/lib/outbox-files";
import type { Note } from "@/types/feed";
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

// The Outbox queue on this device (ADR-0009). Items live in IndexedDB
// before they show, so closing the app loses none; one tab sends at a time
// (a Web Lock, shared with the service worker's Background Sync in
// public/sw.js, which reads the same database). Only the account that made
// an item sends it: CURRENT names who is signed in here, for the worker.

const DB = "core-outbox";
const STORE = "items";
export const OUTBOX_LOCK = "core-outbox";
export const OUTBOX_CHANNEL = "core-outbox";
export const OUTBOX_SYNC_TAG = "core-outbox";
const CURRENT = "current-account";

const db = createStore(DB, STORE);
const isItem = (v: unknown): v is OutboxItem => typeof v === "object" && v !== null && "kind" in v && "key" in v;

async function loadItems(account: string): Promise<OutboxItem[]> {
  try {
    const all = await entries(db);
    return ordered(forAccount(all.map(([, v]) => v).filter(isItem), account));
  } catch {
    return [];
  }
}

const channel = typeof BroadcastChannel === "undefined" ? undefined : new BroadcastChannel(OUTBOX_CHANNEL);
const announce = () => channel?.postMessage("changed");

// journalSent puts the entry coreban answered in its read, and marks the
// list to read again (coregateway#177). An edit kept as a conflict copy is
// noted on the entry, which says so.
function journalSent(queryClient: QueryClient, item: OutboxItem, answer: unknown) {
  if (item.kind === "journal-delete") {
    queryClient.removeQueries({ queryKey: journalKeys.entry((item.shows as JournalShows).name), exact: true });
  } else if (answer && typeof answer === "object") {
    const shows = item.shows as JournalShows;
    if (item.kind === "journal-rename") {
      if (shows.from) queryClient.removeQueries({ queryKey: journalKeys.entry(shows.from), exact: true });
      queryClient.setQueryData(journalKeys.entry(shows.name), answer as JournalFull);
    } else {
      const done = answer as JournalWritten;
      if (done.entry) queryClient.setQueryData(journalKeys.entry(done.entry.name), done.entry);
      if (done.conflict_copy) queryClient.setQueryData(journalKeys.conflict(done.entry.name), done.conflict_copy);
      if (done.moved_from && done.entry) {
        queryClient.removeQueries({ queryKey: journalKeys.entry(done.moved_from), exact: true });
        queryClient.setQueryData(journalKeys.moved(done.moved_from), done.entry.name);
      }
    }
  }
  void queryClient.invalidateQueries({ queryKey: ["journal", "entries"] });
}

// sent applies what a service confirmed to the views that show it, so it
// doesn't blink out between leaving the queue and the next read: a note to
// every Feed view that shows plain notes, a record to its budget list.
function sent(
  queryClient: QueryClient,
  item: OutboxItem,
  answer: unknown,
  merged?: BoardSaveBody,
  queue: OutboxItem[] = [],
) {
  if (item.kind === "record") return recordSent(queryClient, item, answer);
  if (item.kind === "journal-write" || item.kind === "journal-rename" || item.kind === "journal-delete") {
    return journalSent(queryClient, item, answer);
  }
  if (item.kind === "board-save") return boardSent(queryClient, item, answer, merged);
  if (item.kind === "board" || item.kind === "board-title") {
    void queryClient.invalidateQueries({ queryKey: ["boards"] });
    return;
  }
  if (item.kind === "board-delete") {
    queryClient.removeQueries({ queryKey: boardKey(boardOf(item)) });
    void queryClient.invalidateQueries({ queryKey: ["boards"] });
    return;
  }
  if (item.kind === "record-tag" || item.kind === "record-tag-change") {
    void queryClient.invalidateQueries({ queryKey: budgetKeys.tags() });
    if (item.kind === "record-tag-change") void queryClient.invalidateQueries({ queryKey: feedKey });
    return;
  }
  if (item.kind.startsWith("kanban-")) {
    kanbanSent(queryClient, item, answer);
    return;
  }
  if (item.kind === "quest" || item.kind.startsWith("quest-")) {
    const quest = answer as Quest | null;
    if (quest?.id) {
      queryClient.setQueryData<Quest[]>(questKeys.list(), (d) =>
        d && [...d.filter((q) => q.id !== quest.id), quest].sort((a, b) => a.position - b.position),
      );
    }
    void queryClient.invalidateQueries({ queryKey: questKeys.all });
    // The last one of the day makes a message.
    if (item.kind === "quest-day") void queryClient.invalidateQueries({ queryKey: messagesKey });
    return;
  }
  if (item.kind === "tag") {
    if (answer && typeof answer === "object") {
      const tag = answer as Tag;
      queryClient.setQueryData<Tag[]>(budgetKeys.tagsList(), (d) => {
        if (!d) return d;
        return d.some((t) => t.id === tag.id) ? d.map((t) => (t.id === tag.id ? tag : t)) : [...d, tag];
      });
    }
    void queryClient.invalidateQueries({ queryKey: budgetKeys.tags() });
    return;
  }
  if (
    item.kind === "note-edit" ||
    item.kind === "note-archive" ||
    item.kind === "note-pin" ||
    item.kind === "note-page" ||
    item.kind === "note-snapshot"
  ) {
    // The server's note, with the fields its edit time kept, takes the
    // device's copy (coregateway#96).
    if (answer && typeof answer === "object") noteSent(queryClient, answer as Note);
    void queryClient.invalidateQueries({ queryKey: feedKey });
    if (item.kind === "note-archive") {
      // Archiving a linked note archives its card or deletes its reminder.
      void queryClient.invalidateQueries({ queryKey: ["kanban"] });
      void queryClient.invalidateQueries({ queryKey: budgetKeys.all });
    }
    return;
  }
  if (item.kind === "note-delete") {
    const note = (item.shows as EditShows | undefined)?.note;
    if (note) noteRemoved(queryClient, note.id);
    void queryClient.invalidateQueries({ queryKey: feedKey });
    return;
  }
  if (item.kind === "record-edit") {
    recordSent(queryClient, item, answer);
    // A new date or time moves the record's note, as a direct edit did
    // (coreban ADR-0005): sync it from the record corefinance answered.
    const kind = (item.shows as EditShows | undefined)?.kind;
    if (kind && answer && typeof answer === "object") {
      void syncBudgetNotes([syncRecordOf(kind, answer as Expense | Income)])
        .catch(() => {})
        .then(() => queryClient.invalidateQueries({ queryKey: feedKey }));
    } else {
      void queryClient.invalidateQueries({ queryKey: feedKey });
    }
    return;
  }
  if (item.kind === "record-share-paid") {
    sharePaidSent(queryClient, item, answer, untickPending(queue, item));
    return;
  }
  if (item.kind === "record-delete") {
    recordRemoved(queryClient, item);
    void queryClient.invalidateQueries({ queryKey: budgetKeys.all });
    invalidateMoneyReads(queryClient);
    void queryClient.invalidateQueries({ queryKey: feedKey });
    return;
  }
  if (item.kind === "record-note-delete") {
    // The note either goes (a budget-made one) or stays as a deleted line
    // (one posted from the Feed): the Feed's read says which.
    void queryClient.invalidateQueries({ queryKey: feedKey });
    return;
  }
  if (item.kind === "record-note") {
    void queryClient.invalidateQueries({ queryKey: feedKey });
    return;
  }
  if (item.kind === "record-sync") {
    // The sync is the last part to go: a capture's note takes the waiting
    // note's place until the refetch has the server's copy (coregateway#102).
    const [waiting] = waitingRecordNotes([item], []);
    if (waiting?.note.origin === "feed") noteSent(queryClient, waiting.note, ["all", "budget"]);
    void queryClient.invalidateQueries({ queryKey: feedKey });
    return;
  }
  if (item.kind !== "note" || !answer || typeof answer !== "object") return;
  noteSent(queryClient, answer as Note, ["all", "notes"]);
}

// sharePaidSent applies a share ticked paid or unpaid: the lists and money
// reads read again, and the reimbursement it made or took away gets or
// loses its Feed note (coreban ADR-0005). A failed note sync only delays
// it to the Feed's next sync.
// A tick paid with an untick already waiting behind it gets no note: its
// reimbursement is about to go.
function sharePaidSent(queryClient: QueryClient, item: OutboxItem, answer: unknown, takenBack = false) {
  const shows = item.shows as SharePaidShows | undefined;
  void queryClient.invalidateQueries({ queryKey: budgetKeys.all });
  invalidateMoneyReads(queryClient);
  if (!shows || takenBack) return;
  const view = answer as Expense | null;
  const made = view?.shares?.find((s) => s.id === shows.share_id)?.income_id;
  const note = shows.paid
    ? made
      ? fetchIncome(made).then((income) => syncBudgetNotes([syncRecordOf("income", income)]))
      : Promise.resolve()
    : shows.income_id
      ? deleteBudgetNote("income", shows.income_id)
      : Promise.resolve();
  void note.catch(() => {}).finally(() => queryClient.invalidateQueries({ queryKey: feedKey }));
}

// noteSent puts a just-sent note into the Feed views that show it, by id,
// so it doesn't blink out between leaving the queue and the next read.
function noteSent(queryClient: QueryClient, note: Note, views?: string[]) {
  queryClient.setQueriesData<FeedData>(
    {
      queryKey: feedKey,
      predicate: (q) =>
        isFeedData(q.state.data) && (!views || views.includes(q.queryKey[feedKey.length] as string)),
    },
    (d) => {
      if (!d) return d;
      const has = d.pages.some((p) => p.notes.some((n) => n.id === note.id));
      return has ? replaceNote(d, note) : appendNote(d, note);
    },
  );
}

// noteRemoved drops a just-deleted note from every Feed view.
function noteRemoved(queryClient: QueryClient, id: string) {
  queryClient.setQueriesData<FeedData>(
    { queryKey: feedKey, predicate: (q) => isFeedData(q.state.data) },
    (d) => removeNote(d, id),
  );
}



// kanbanSent applies a confirmed board, column, card or label write to the
// views that show it, then lets a fresh read settle the order
// (coregateway#97).
function kanbanSent(queryClient: QueryClient, item: OutboxItem, answer: unknown) {
  // A card or reminder made from a Feed note turns that note into a link
  // on coreban: the Feed reads it again.
  if ((item.body as { note?: unknown } | null)?.note) void queryClient.invalidateQueries({ queryKey: feedKey });
  if (item.kind.startsWith("kanban-reminder")) {
    void queryClient.invalidateQueries({ queryKey: ["kanban", "reminders"] });
    return;
  }
  const shows = item.shows as { board_id?: string; label_id?: string } | undefined;
  const boardId = shows?.board_id;
  if (!boardId) return;
  const boardQ = ["kanban", "board", boardId];
  // This week shows every weekly board: any board write can change it.
  void queryClient.invalidateQueries({ queryKey: thisWeekKey });
  const a = answer as Partial<KanbanBoard & KanbanColumn & KanbanCard & KanbanLabel> | null;
  const board = (f: (b: KanbanBoard) => KanbanBoard) =>
    queryClient.setQueryData<KanbanBoard>(boardQ, (b) => (b ? f(b) : b));
  // cardIn puts coreban's answer for a card on the board: an archived card
  // leaves it; one already in its column stays where it sits; one landing
  // in a new column goes to the slot it was moved to, or the bottom.
  const cardIn = (b: KanbanBoard, card: KanbanCard, index?: number) => {
    const inPlace = b.columns?.some((c) => c.id === card.column_id && (c.cards ?? []).some((k) => k.id === card.id));
    return {
      ...b,
      columns: b.columns?.map((c) => {
        const rest = (c.cards ?? []).filter((k) => k.id !== card.id);
        // A weekly board's card planned out of the week it shows leaves it.
        const elsewhere = b.cadence === "weekly" && b.week !== undefined && card.week !== undefined && card.week !== b.week;
        if (card.archived_at || elsewhere || c.id !== card.column_id) return { ...c, cards: rest };
        if (inPlace) return { ...c, cards: (c.cards ?? []).map((k) => (k.id === card.id ? card : k)) };
        const slot = index === undefined ? rest.length : Math.max(0, Math.min(index, rest.length));
        return { ...c, cards: [...rest.slice(0, slot), card, ...rest.slice(slot)] };
      }),
    };
  };

  if (item.kind === "kanban-board") {
    if (answer && typeof answer === "object") {
      queryClient.setQueryData<KanbanBoard>(boardQ, answer as KanbanBoard);
      queryClient.setQueryData<KanbanBoard[]>(["kanban", "boards"], (list) => {
        if (!list) return list;
        const b = answer as KanbanBoard;
        return list.some((x) => x.id === b.id)
          ? list.map((x) => (x.id === b.id ? { ...x, name: b.name, updated_at: b.updated_at } : x))
          : [...list, { id: b.id, name: b.name, created_at: b.created_at, updated_at: b.updated_at }];
      });
    }
    return;
  }
  if (item.kind === "kanban-board-title") {
    const name = a?.name ?? (item.body as { name?: string }).name;
    if (name) board((b) => ({ ...b, name }));
    queryClient.setQueryData<KanbanBoard[]>(["kanban", "boards"], (list) =>
      list?.map((b) => (b.id === boardId && name ? { ...b, name } : b)),
    );
    return;
  }
  if (item.kind === "kanban-week-edit") {
    // The week, its review, and This week read the goal and retro again.
    void queryClient.invalidateQueries({ queryKey: boardQ });
    return;
  }
  if (item.kind === "kanban-board-cadence") {
    // Switching plans or hides cards: the board reads again.
    void queryClient.invalidateQueries({ queryKey: boardQ });
    void queryClient.invalidateQueries({ queryKey: ["kanban", "boards"] });
    return;
  }
  if (item.kind === "kanban-board-default") {
    // Setting one clears the others: every board reads again.
    void queryClient.invalidateQueries({ queryKey: ["kanban"] });
    return;
  }
  if (item.kind === "kanban-board-delete") {
    queryClient.removeQueries({ queryKey: boardQ });
    queryClient.setQueryData<KanbanBoard[]>(["kanban", "boards"], (list) => list?.filter((b) => b.id !== boardId));
    return;
  }
  if (item.kind === "kanban-column") {
    if (a) board((b) => ({ ...b, columns: [...(b.columns ?? []).filter((c) => c.id !== a.id), a as KanbanColumn] }));
  } else if (item.kind === "kanban-column-edit" || item.kind === "kanban-column-move") {
    if (a) board((b) => ({ ...b, columns: b.columns?.map((c) => (c.id === a.id ? { ...c, ...a, cards: c.cards } : c)) }));
  } else if (item.kind === "kanban-column-delete") {
    const columnId = (item.shows as { column_id?: string } | undefined)?.column_id;
    board((b) => ({ ...b, columns: b.columns?.filter((c) => c.id !== columnId) }));
  } else if (item.kind === "kanban-card") {
    if (a) board((b) => cardIn(b, a as KanbanCard));
  } else if (item.kind === "kanban-card-edit" || item.kind === "kanban-card-move" || item.kind === "kanban-card-label" || item.kind === "kanban-card-blocker") {
    const index = item.kind === "kanban-card-move" ? (item.shows as { index?: number } | undefined)?.index : undefined;
    if (a) board((b) => cardIn(b, a as KanbanCard, index));
  } else if (item.kind === "kanban-card-delete" || item.kind === "kanban-card-transfer") {
    // A card moved to another board leaves this one as a deleted one does;
    // the board it went to reads again.
    if (item.kind === "kanban-card-transfer") {
      const to = (item.body as { board_id?: string } | undefined)?.board_id;
      if (to) void queryClient.invalidateQueries({ queryKey: ["kanban", "board", to] });
    }
    const cardId = (item.shows as { card_id?: string } | undefined)?.card_id;
    board((b) => ({
      ...b,
      columns: b.columns?.map((c) => ({ ...c, cards: (c.cards ?? []).filter((k) => k.id !== cardId) })),
    }));
    queryClient.setQueryData<KanbanCard[]>(["kanban", "board", boardId, "archived"], (list) =>
      list?.filter((k) => k.id !== cardId),
    );
  }
  if (item.kind === "kanban-label" || item.kind === "kanban-label-edit" || item.kind === "kanban-label-delete") {
    void queryClient.invalidateQueries({ queryKey: ["kanban", "board", boardId, "labels"] });
  }
  void queryClient.invalidateQueries({ queryKey: boardQ });
  void queryClient.invalidateQueries({ queryKey: ["kanban", "reminders"] });
}

function recordSent(queryClient: QueryClient, item: OutboxItem, answer: unknown) {
  const kind: LedgerKind =
    (item.shows as EditShows | undefined)?.kind ?? (item.path.includes("/incomes") ? "income" : "expense");
  if (answer && typeof answer === "object") {
    const entry = entryOf(kind, answer as Expense | Income);
    queryClient.setQueryData<Entry[]>([...budgetKeys[kind === "expense" ? "expenses" : "incomes"](), "all"], (d) => {
      if (!d) return d;
      return d.some((e) => e.id === entry.id) ? d.map((e) => (e.id === entry.id ? entry : e)) : [...d, entry];
    });
  }
  void queryClient.invalidateQueries({ queryKey: budgetKeys.all });
  invalidateMoneyReads(queryClient);
}

// recordRemoved drops a just-deleted record from its list.
function recordRemoved(queryClient: QueryClient, item: OutboxItem) {
  const shows = item.shows as EditShows | undefined;
  if (!shows?.record || !shows.kind) return;
  const kind = shows.kind;
  queryClient.setQueryData<Entry[]>([...budgetKeys[kind === "expense" ? "expenses" : "incomes"](), "all"], (d) =>
    d?.filter((e) => e.id !== shows.record!.id),
  );
}

// boardSent keeps the board's new revision, the doc coredraw kept (the
// later of this device's and another's) and, after a merge, the scene it
// now holds, for when the board opens next, and tells open editors.
function boardSent(queryClient: QueryClient, item: OutboxItem, answer: unknown, merged?: BoardSaveBody) {
  const id = boardOf(item);
  const board = answer as Partial<Board> | null;
  if (typeof board?.revision !== "number") return;
  const revision = board.revision;
  const saved = merged ?? (item.body as BoardSaveBody);
  const doc = typeof board.doc === "string" ? board.doc : saved.doc;
  queryClient.setQueryData<Board>(boardKey(id), (b) =>
    b
      ? {
          ...b,
          revision,
          snapshot: saved.snapshot,
          snapshot_version: saved.snapshot_version,
          doc,
          ...(board.doc_edited_at && { doc_edited_at: board.doc_edited_at }),
        }
      : b,
  );
  void queryClient.invalidateQueries({ queryKey: ["boards"] });
  announceBoardSaved({
    id,
    revision,
    doc,
    ...(board.doc_edited_at && { doc_edited_at: board.doc_edited_at }),
    scene: { snapshot: saved.snapshot, snapshot_version: saved.snapshot_version },
  });
}

const json = { "Content-Type": "application/json" };

// repointKanbanLabel points the writes waiting on a label made offline at
// the label coreban matched by name, so its card links find it
// (coregateway#42, #97).
async function repointKanbanLabel(account: string, item: OutboxItem, answer: unknown) {
  const matched = answer as { id?: string; matched?: boolean } | null;
  if (!matched?.matched || !matched.id || matched.id === item.id) return;
  const changed = repointLabelWrites(await loadItems(account), item.id, matched.id);
  if (changed.length > 0) await setMany(changed.map((i) => [i.key, i]), db).catch(() => {});
}

// repointTag points the record links waiting on a tag made offline at the
// tag corefinance answered: the owner's tag of that name, when another
// device made it first.
async function repointTag(account: string, item: OutboxItem, answer: unknown) {
  const tag = answer as { id?: string } | null;
  if (!tag?.id || tag.id === item.id) return;
  const changed = repointTagWrites(await loadItems(account), item.id, tag.id);
  if (changed.length > 0) await setMany(changed.map((i) => [i.key, i]), db).catch(() => {});
}

// fillIncomeId gives the unticks waiting for a share the reimbursement
// its tick paid just made, so each takes that income's Feed note with it.
async function fillIncomeId(account: string, item: OutboxItem, answer: unknown) {
  const incomeId = madeIncomeId(item, answer);
  if (!incomeId) return;
  const changed = withIncomeId(await loadItems(account), item, incomeId);
  if (changed.length > 0) await setMany(changed.map((i) => [i.key, i]), db).catch(() => {});
}

// removeIfSame deletes the stored item only if it is still the one sent,
// in one transaction.
const removeIfSame = (item: OutboxItem) =>
  db("readwrite", (store) => {
    const req = store.get(item.key);
    req.onsuccess = () => sameItem(req.result, item) && store.delete(item.key);
    return promisifyRequest(store.transaction);
  });

// fileIO reserves and uploads a queued note's files, keeping its progress
// in the queue unless the item was discarded meanwhile.
const fileIO = (key: string, report?: (bytes: number) => void): FileIO => ({
  reserve: async (body) => {
    try {
      const res = await fetch(`${apiBaseUrl}${ATTACHMENTS_PATH}`, {
        method: "POST",
        headers: json,
        credentials: "include",
        body: JSON.stringify(body),
      });
      return { status: res.status, body: await res.json().catch(() => null) };
    } catch {
      return {};
    }
  },
  put: (link, blob, progress) =>
    new Promise((resolve) => {
      // XHR, not fetch: its upload progress is what the note shows.
      const xhr = new XMLHttpRequest();
      xhr.open(link.method, link.url);
      for (const [name, value] of Object.entries(link.headers)) xhr.setRequestHeader(name, value);
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable) progress?.(e.loaded);
      };
      xhr.onload = () => resolve(xhr.status);
      xhr.onerror = () => resolve(undefined);
      xhr.onabort = () => resolve(undefined);
      xhr.send(blob);
    }),
  report,
  // One transaction, so a Discard can't land between the look and the
  // write and be undone.
  save: (item) =>
    db("readwrite", (store) => {
      const req = store.get(key);
      req.onsuccess = () => req.result && store.put(item, key);
      return promisifyRequest(store.transaction);
    }).catch(() => {}),
});

// deliver makes an item's request, after uploading its files when it has
// any. status is undefined for a network error; file names the file that
// didn't go; item is the item with its upload progress; gone is set when
// the item was discarded while its files went up, so it isn't posted.
async function deliver(
  item: OutboxItem,
  report?: (bytes: number) => void,
): Promise<{
  status?: number;
  body: unknown;
  item: OutboxItem;
  file?: string;
  gone?: true;
  merged?: BoardSaveBody;
}> {
  if (item.kind === "board-save") {
    const r = await saveBoardMerging(item.path, item.body as BoardSaveBody);
    return { status: r.status, body: r.body ?? null, item, ...(r.merged && { merged: r.sent }) };
  }
  let current = item;
  if (item.files?.length) {
    const r = await sendFiles(item, fileIO(item.key, report));
    if (!r.ok) return { status: r.status, body: r.body, item: r.item, file: r.file };
    current = r.item;
    if (!(await get(item.key, db).catch(() => undefined))) return { body: null, item: current, gone: true };
  }
  try {
    const res = await fetch(`${apiBaseUrl}${item.path}`, {
      method: item.method,
      headers: json,
      credentials: "include",
      body: JSON.stringify(item.body),
    });
    return { status: res.status, body: await res.json().catch(() => null), item: current };
  } catch {
    return { body: null, item: current };
  }
}

interface Outbox {
  // This account's items, in the order they were made.
  items: OutboxItem[];
  // Bytes of each item with files that its upload has sent so far, by key.
  uploaded: Record<string, number>;
  // Whether this account can queue: demo guests can't.
  enabled: boolean;
  enqueue(item: OutboxItem): Promise<void>;
  // enqueueAll keeps several items at once, or none of them.
  enqueueAll(items: OutboxItem[]): Promise<void>;
  // peek reads one item as stored, whether or not this tab has loaded it.
  peek(key: string): Promise<OutboxItem | undefined>;
  // settled waits up to ms for an item's first answer: "sent", the item
  // once refused or retried (its status says which), or "waiting" when
  // there is none yet (offline, or slow).
  settled(key: string, ms: number): Promise<"sent" | "waiting" | OutboxItem>;
  retry(key: string): Promise<void>;
  discard(key: string): Promise<void>;
  // signOut signs out, warning first if anything is still waiting; it
  // resolves false when the owner chose to stay.
  signOut(): Promise<boolean>;
}

const OutboxContext = createContext<Outbox | null>(null);

export function OutboxProvider({ children }: { children: ReactNode }) {
  const { user, isGuest, logout } = useAuth();
  const queryClient = useQueryClient();
  const account = user && !isGuest ? user.id : undefined;
  const [items, setItems] = useState<OutboxItem[]>([]);
  // The same items, for callbacks that must not wait on a render.
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const [uploaded, setUploaded] = useState<Record<string, number>>({});
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const asked = useRef(false);
  const [confirming, setConfirming] = useState<((stay: boolean) => void) | null>(null);

  const reload = useCallback(async () => {
    const next = account ? await loadItems(account) : [];
    setItems(next);
    // A confirmed or discarded item takes its upload progress with it.
    setUploaded((progress) => {
      const keys = new Set(next.map((i) => i.key));
      const kept = Object.entries(progress).filter(([key]) => keys.has(key));
      return kept.length === Object.keys(progress).length ? progress : Object.fromEntries(kept);
    });
  }, [account]);

  const reportUpload = useCallback((key: string, bytes: number) => {
    setUploaded((progress) => (progress[key] === bytes ? progress : { ...progress, [key]: bytes }));
  }, []);

  const run = useCallback(async () => {
    if (!account) return;
    clearTimeout(timer.current);
    const go = async () => {
      for (;;) {
        const all = await loadItems(account);
        const now = Date.now();
        const next = sendable(all, now)[0];
        if (!next) {
          // Wake for the soonest retry still waiting out its backoff.
          const soonest = Math.min(
            ...all.filter((i) => i.state === "waiting" && i.retry_at).map((i) => i.retry_at!),
          );
          if (Number.isFinite(soonest)) timer.current = setTimeout(() => void run(), Math.max(0, soonest - now));
          return;
        }
        if (typeof navigator !== "undefined" && navigator.onLine === false) return;
        const r = await deliver(next, (bytes) => reportUpload(next.key, bytes));
        if (r.gone) {
          await reload();
          continue;
        }
        // A delete of something already gone has done its job; a record's
        // note kept from the Feed (409) is left as it is.
        const done =
          (next.method === "DELETE" && r.status === 404) ||
          (next.kind === "record-note-delete" && (r.status === 404 || r.status === 409));
        const outcome = done ? "sent" : outcomeOf(r.status);
        if (outcome === "signed-out") return;
        // Discarded while it was on its way, or replaced by a newer one
        // (a board's next save): nothing to mark.
        const stored = (await get(next.key, db).catch(() => undefined)) as OutboxItem | undefined;
        const still = sameItem(stored, next);
        if (outcome === "sent" && stored === undefined) {
          // Discarded while it was on its way, yet it landed: take a create
          // back with a delete, and show nothing of it (coregateway#97).
          // A share's tick is taken back with the opposite tick.
          const undo =
            undoOfCreate(next, new Date(), newId()) ?? undoOfSharePaid(next, r.body, new Date(), nextSeq());
          if (undo) await set(undo.key, undo, db).catch(() => {});
          await removeIfSame(next).catch(() => {});
          await reload();
          announce();
          continue;
        }
        if (outcome === "sent") {
          if (next.kind === "kanban-label") await repointKanbanLabel(account, next, r.body);
          if (next.kind === "tag") await repointTag(account, next, r.body);
          if (next.kind === "record-share-paid") await fillIncomeId(account, next, r.body);
          sent(queryClient, next, r.body, r.merged, all);
          // A delete that fails would send the same item again at once:
          // stop, and let the next wake try. The item's files go with it.
          const gone = await removeIfSame(next).then(
            () => true,
            () => false,
          );
          if (!gone) {
            await reload();
            return;
          }
        } else if (!still) {
          // gone already
        } else if (outcome === "refused") {
          // A board gone is gone for good: say so, whatever coredraw said.
          const gone = r.status === 404 && next.kind.startsWith("board");
          const refused: OutboxItem = r.file
            ? refusedFile(r.item, r.file, r.status!, r.body)
            : withFailure(r.item, "refused", now, gone ? DELETED_ELSEWHERE : refusalReason(r.status!, r.body));
          refused.status = r.status;
          await set(next.key, refused, db).catch(() => {});
        } else {
          // Kept with the retry: a sheet waiting on it can tell a 502 for a
          // missing exchange rate from the network.
          const error = (r.body as { error?: unknown } | null)?.error;
          const retried: OutboxItem = { ...withFailure(r.item, "retry", now), status: r.status };
          if (typeof error === "string" && error.trim()) retried.reason = error;
          await set(next.key, retried, db).catch(() => {});
        }
        await reload();
        announce();
        // A network error or a busy service: the rest would fare the same.
        if (outcome === "retry") {
          const after = await loadItems(account);
          const soonest = Math.min(...after.filter((i) => i.retry_at).map((i) => i.retry_at!));
          if (Number.isFinite(soonest)) timer.current = setTimeout(() => void run(), Math.max(0, soonest - Date.now()));
          return;
        }
      }
    };
    const locks = typeof navigator !== "undefined" ? navigator.locks : undefined;
    if (!locks) return go();
    await locks.request(OUTBOX_LOCK, { ifAvailable: true }, async (lock) => {
      if (lock) return go();
      // Another tab or the service worker is sending; look again shortly
      // in case it stops (a retry, a 401) with items still waiting.
      timer.current = setTimeout(() => void run(), 5000);
    });
  }, [account, queryClient, reload, reportUpload]);

  // Load and send on sign-in, back online, back in view, and whenever
  // another tab or the service worker changed the queue.
  useEffect(() => {
    if (!account) {
      // Signed out, a session that ended, or a demo guest: the service
      // worker must send nobody's items with whatever cookie is here.
      void del(CURRENT, db).catch(() => {});
      setItems([]);
      return;
    }
    void set(CURRENT, account, db).catch(() => {});
    void reload().then(run);
    const wake = () => void reload().then(run);
    const visible = () => document.visibilityState === "visible" && wake();
    window.addEventListener("online", wake);
    document.addEventListener("visibilitychange", visible);
    // Another tab or the service worker sent or changed something: what it
    // sent shows once the Feed reads it again, and sending carries on here.
    const onMessage = () => {
      void queryClient.invalidateQueries({ queryKey: feedKey });
      void queryClient.invalidateQueries({ queryKey: budgetKeys.all });
      void queryClient.invalidateQueries({ queryKey: ["boards"] });
      // Kanban boards, cards, labels and reminders another tab or the
      // service worker sent.
      void queryClient.invalidateQueries({ queryKey: ["kanban"] });
      void queryClient.invalidateQueries({ queryKey: questKeys.all });
      void queryClient.invalidateQueries({ queryKey: messagesKey });
      void reload().then(run);
    };
    channel?.addEventListener("message", onMessage);
    const sw = typeof navigator !== "undefined" ? navigator.serviceWorker : undefined;
    sw?.addEventListener("message", onMessage);
    return () => {
      clearTimeout(timer.current);
      window.removeEventListener("online", wake);
      document.removeEventListener("visibilitychange", visible);
      channel?.removeEventListener("message", onMessage);
      sw?.removeEventListener("message", onMessage);
    };
  }, [account, queryClient, reload, run]);

  const enqueueAll = useCallback(
    async (added: OutboxItem[]) => {
      // Written before it shows: once the owner sees it, it is kept.
      await setMany(
        added.map((i) => [i.key, i]),
        db,
      );
      const keys = new Set(added.map((i) => i.key));
      setItems((all) => ordered([...all.filter((i) => !keys.has(i.key)), ...added]));
      announce();
      if (!asked.current) {
        asked.current = true;
        void navigator.storage?.persist?.().catch(() => {});
      }
      // Where the browser has it, Background Sync sends after the app has
      // closed (Chrome on Android); elsewhere the next open does.
      void navigator.serviceWorker?.ready
        .then((r) => (r as ServiceWorkerRegistration & { sync?: { register(tag: string): Promise<void> } }).sync?.register(OUTBOX_SYNC_TAG))
        .catch(() => {});
      void run();
    },
    [run],
  );
  const enqueue = useCallback((item: OutboxItem) => enqueueAll([item]), [enqueueAll]);

  const peek = useCallback(
    (key: string) => get(key, db).catch(() => undefined) as Promise<OutboxItem | undefined>,
    [],
  );

  const settled = useCallback(async (key: string, ms: number) => {
    // With no connection, or one the queue already knows is down (a
    // network error on an earlier write), there is no answer to wait for:
    // the write carries on in the queue at once. The queue as this tab
    // last loaded it says so; reading it again can be slow.
    if (typeof navigator !== "undefined" && navigator.onLine === false) return "waiting" as const;
    if (unreachable(itemsRef.current)) return "waiting" as const;
    // Never longer than ms, however slow the device's storage is.
    let over = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<"waiting">((resolve) => {
      timer = setTimeout(() => {
        over = true;
        resolve("waiting");
      }, ms);
    });
    const poll = async (): Promise<"sent" | "waiting" | OutboxItem> => {
      while (!over) {
        const item = (await get(key, db).catch(() => undefined)) as OutboxItem | undefined;
        if (!item) return "sent";
        if (item.state === "refused" || (item.attempts > 0 && item.status !== undefined)) return item;
        // A retry on the network.
        if (item.attempts > 0) return "waiting";
        await new Promise((r) => setTimeout(r, 100));
      }
      return "waiting";
    };
    try {
      return await Promise.race([poll(), timeout]);
    } finally {
      clearTimeout(timer);
    }
  }, []);

  const retry = useCallback(
    async (key: string) => {
      const item = (await get(key, db).catch(() => undefined)) as OutboxItem | undefined;
      if (!item) return;
      const { reason: _, retry_at: __, ...rest } = item;
      // A refused item starts over. One waiting out its backoff is sent now
      // and keeps its count, so another failure waits longer, not shorter.
      const refused = item.state === "refused";
      const again: OutboxItem = { ...rest, state: "waiting", attempts: refused ? 0 : item.attempts };
      // Its files go up again: a note refused because one never arrived
      // whole can then succeed.
      if (refused && rest.files) again.files = withoutReasons(rest.files).map(({ uploaded: _, ...f }) => f);
      await set(key, again, db).catch(() => {});
      await reload();
      announce();
      void run();
    },
    [reload, run],
  );

  const discard = useCallback(
    async (key: string) => {
      // A record's tags and note go with it.
      const all = account ? await loadItems(account) : [];
      const item = all.find((i) => i.key === key);
      const parts = item ? partsOf(all, item) : [];
      await Promise.all([key, ...parts.map((p) => p.key)].map((k) => del(k, db))).catch(() => {});
      await reload();
      announce();
      void run();
    },
    [account, reload, run],
  );

  const signOut = useCallback(async () => {
    // Every item counts here, a record's waiting tags and note too.
    const waiting = account ? (await loadItems(account)).length : 0;
    if (waiting > 0) {
      const stay = await new Promise<boolean>((resolve) => setConfirming(() => resolve));
      setConfirming(null);
      if (stay) return false;
    }
    // Deleted before signing out, so closing the tab right after can't leave
    // them on the device (coregateway#283, H13); put back if that fails.
    const mine = account ? await loadItems(account).catch(() => []) : [];
    await Promise.all(mine.map((i) => del(i.key, db))).catch(() => {});
    try {
      await logout();
    } catch (e) {
      await Promise.all(mine.map((i) => set(i.key, i, db))).catch(() => {});
      announce();
      throw e;
    }
    void del(CURRENT, db)
      .catch(() => {})
      .then(announce);
    return true;
  }, [account, logout]);

  const value = useMemo<Outbox>(
    () => ({ items, uploaded, enabled: !!account, enqueue, enqueueAll, peek, settled, retry, discard, signOut }),
    [items, uploaded, account, enqueue, enqueueAll, peek, settled, retry, discard, signOut],
  );
  // What the owner made, or, when only a record's parts wait, those.
  const count = primary(items).length || items.length;
  return (
    <OutboxContext.Provider value={value}>
      {children}
      <AlertDialog open={confirming !== null} onOpenChange={(open) => !open && confirming?.(true)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {count === 1 ? "1 item hasn't sent" : `${count} items haven't sent`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              Signing out deletes {count === 1 ? "it" : "them"} from this device. Stay signed in and connect to send{" "}
              {count === 1 ? "it" : "them"} first, or sign out anyway.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="min-h-11" onClick={() => confirming?.(true)}>
              Stay signed in
            </AlertDialogCancel>
            <AlertDialogAction className="min-h-11" onClick={() => confirming?.(false)}>
              Sign out anyway
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </OutboxContext.Provider>
  );
}

const none: Outbox = {
  items: [],
  uploaded: {},
  enabled: false,
  enqueue: async () => {},
  enqueueAll: async () => {},
  peek: async () => undefined,
  settled: async () => "waiting",
  retry: async () => {},
  discard: async () => {},
  signOut: async () => true,
};

export function useOutbox(): Outbox {
  return useContext(OutboxContext) ?? none;
}

// useSignOut signs out through the Outbox queue's warning when there is
// one, and plainly elsewhere.
export function useSignOut(): () => Promise<boolean> {
  const outbox = useContext(OutboxContext);
  const { logout } = useAuth();
  return useCallback(async () => {
    if (outbox) return outbox.signOut();
    await logout();
    return true;
  }, [outbox, logout]);
}
