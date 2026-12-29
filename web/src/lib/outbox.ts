// The Outbox queue (ADR-0009): every write the web makes waits here, in
// IndexedDB on this device, until its service confirms it. These are the
// rules for what goes next and what an answer means; the sending itself is
// in contexts/outbox-context.tsx, and public/sw.js follows the same rules
// for Background Sync.
import type { QueuedFile } from "@/lib/outbox-files";

// An item is one write, stored as the request it makes, so anything that
// can replay a request (a tab, the service worker) can send it.
export interface OutboxItem {
  // Where it is stored: one key per account and record.
  key: string;
  // The web-picked id of the record the write makes or changes.
  id: string;
  // The account that made it; only that account ever sends it.
  account: string;
  // note: a Feed note or reply; note-edit, note-archive, note-pin, note-page,
  // note-delete and note-snapshot: a change to one. record: a new expense or income, with
  // its parts record-tag (a tag on it), record-note (the Feed note a
  // capture posts for it) and record-sync (placing its note on its date);
  // record-edit, record-delete, record-note-delete, record-tag-change and
  // record-share-paid (ticking a share paid or unpaid): a change to one.
  // board, board-title and board-save: a draw board's create, rename and
  // save. journal-write, journal-rename and journal-delete: a journal
  // entry's text (made when new), its name, and its move to the trash
  // (coregateway#177). quest, quest-edit, quest-day and quest-delete: a
  // quest, a change to it, its progress on one date (coregateway#209).
  kind: ItemKind;
  method: "POST" | "PATCH" | "PUT" | "DELETE";
  // Same-origin path, e.g. /api/coreban/notes.
  path: string;
  body: unknown;
  // A note's photos and videos, uploaded before the note posts
  // (lib/outbox-files.ts). An item with files is sent by a tab only.
  files?: QueuedFile[];
  // What the item shows as while it waits, beyond its request (a record's
  // peso estimate); never sent.
  shows?: unknown;
  // Set when sending takes more than replaying the request (a board save
  // merges on 409): only a tab sends it, never the service worker.
  tab_only?: true;
  // Ids of the items this one waits for (a reply waits for its note).
  after: string[];
  // When the owner made it, and a tiebreak for writes made the same
  // millisecond; items send in this order.
  made_at: string;
  seq: number;
  // waiting to send, or couldn't send (refused by its service).
  state: "waiting" | "refused";
  // A refusal's reason, in the service's words.
  reason?: string;
  // The last answer's status (a refusal, or a 5xx being retried), so a
  // caller waiting on it can tell them apart.
  status?: number;
  attempts: number;
  // Epoch ms before which a retry waits.
  retry_at?: number;
}

export type ItemKind =
  | "note"
  | "note-edit"
  | "note-archive"
  | "note-pin"
  | "note-page"
  | "note-delete"
  | "note-snapshot"
  | "record"
  | "record-edit"
  | "record-delete"
  | "record-note-delete"
  | "record-tag-change"
  | "record-share-paid"
  | "record-tag"
  | "record-note"
  | "record-sync"
  | "tag"
  | "kanban-board"
  | "kanban-board-title"
  | "kanban-board-cadence"
  | "kanban-board-default"
  | "kanban-week-edit"
  | "kanban-board-delete"
  | "kanban-column"
  | "kanban-column-edit"
  | "kanban-column-move"
  | "kanban-column-delete"
  | "kanban-card"
  | "kanban-card-edit"
  | "kanban-card-move"
  | "kanban-card-delete"
  | "kanban-card-transfer"
  | "kanban-label"
  | "kanban-label-edit"
  | "kanban-label-delete"
  | "kanban-card-label"
  | "kanban-card-blocker"
  | "kanban-reminder"
  | "kanban-reminder-edit"
  | "kanban-reminder-delete"
  | "quest"
  | "quest-edit"
  | "quest-day"
  | "quest-delete"
  | "board"
  | "board-title"
  | "board-save"
  | "board-delete"
  | "journal-write"
  | "journal-rename"
  | "journal-delete"
  | "undo-create";

// SETTLE_MS is how long a form waits for a write's first answer before
// letting it carry on in the queue: long enough that an online refusal the
// owner can fix shows in the form, short enough that a save with no
// connection still feels instant.
export const SETTLE_MS = 1000;

// unreachable tells whether the queue already knows its services can't be
// reached: an item is waiting out a retry after a network error (no
// answer at all). A phone can say it is online with no way through (a
// dead Wi-Fi, a captive portal), so navigator.onLine alone can't tell.
export const unreachable = (items: OutboxItem[]) =>
  items.some((i) => i.state === "waiting" && i.attempts > 0 && i.status === undefined);

export const outboxKey = (account: string, id: string) => `${account}:${id}`;

// Outcome is what the queue does with an answer.
// - sent: confirmed, the item leaves the queue
// - refused: a definite no the owner has to act on (couldn't send)
// - retry: the network, or a service that may answer later
// - signed-out: the session ended; wait for the same account to sign in
export type Outcome = "sent" | "refused" | "retry" | "signed-out";

export function outcomeOf(status: number | undefined): Outcome {
  if (status === undefined) return "retry";
  if (status >= 200 && status < 300) return "sent";
  if (status === 401) return "signed-out";
  if (status === 408 || status === 429 || status >= 500) return "retry";
  return "refused";
}

const byOrder = (a: OutboxItem, b: OutboxItem) =>
  a.made_at < b.made_at ? -1 : a.made_at > b.made_at ? 1 : a.seq - b.seq;

// ordered lists items in the order they were made.
export const ordered = (items: OutboxItem[]) => [...items].sort(byOrder);

// sendable lists, in order, the items that can go now: waiting, out of
// their backoff, and not waiting for an item still in the queue (sent or
// not). An item behind a refused one waits with it; the rest keep going.
export function sendable(items: OutboxItem[], now: number): OutboxItem[] {
  const queued = new Set(items.map((i) => i.id));
  // Kanban writes to one board go strictly in the order they were made:
  // one waiting out a retry holds the ones after it (a column's delete
  // after the move that empties it, two moves to the same slot). A refused
  // one doesn't: the owner acts on it.
  // A write stuck behind a refused item holds nothing either.
  const refused = new Set(items.filter((i) => i.state === "refused").map((i) => i.id));
  const held = new Set<string>();
  return ordered(items).filter((i) => {
    const board = kanbanBoardOf(i);
    const blocked = board !== undefined && held.has(board);
    if (board !== undefined && i.state === "waiting" && !i.after.some((id) => refused.has(id))) held.add(board);
    return !blocked && i.state === "waiting" && (i.retry_at ?? 0) <= now && !i.after.some((id) => queued.has(id));
  });
}

// kanbanBoardOf is the board a kanban write belongs to, if it is one.
export function kanbanBoardOf(item: OutboxItem): string | undefined {
  if (!item.kind.startsWith("kanban")) return undefined;
  return (item.shows as { board_id?: string } | undefined)?.board_id;
}

const BASE_MS = 1000;
const MAX_MS = 5 * 60_000;

// backoffMs is how long the attempt-th retry waits: doubling from a second
// up to five minutes, spread by up to a fifth either way.
export function backoffMs(attempt: number, random = Math.random): number {
  const base = Math.min(MAX_MS, BASE_MS * 2 ** Math.min(attempt, 20));
  if (base === MAX_MS) return MAX_MS;
  return Math.round(base * (0.8 + 0.4 * random()));
}

// withFailure is an item after an answer that wasn't a confirmation.
export function withFailure(
  item: OutboxItem,
  outcome: "refused" | "retry",
  now: number,
  reason?: string,
): OutboxItem {
  if (outcome === "refused") {
    const { retry_at: _, ...rest } = item;
    return { ...rest, state: "refused", reason };
  }
  return { ...item, attempts: item.attempts + 1, retry_at: now + backoffMs(item.attempts) };
}

// refusalReason is what a couldn't send item says, in the service's words
// when it gave any.
// What a write to a record that is gone says (ADR-0009, decision 4).
export const DELETED_ELSEWHERE = "It was deleted on another device.";

export function refusalReason(status: number, body: unknown): string {
  // A write to something gone means it was deleted elsewhere, whatever
  // the service calls that record (ADR-0009, decision 4).
  if (status === 404) return DELETED_ELSEWHERE;
  const error = typeof body === "object" && body !== null ? (body as { error?: unknown }).error : undefined;
  if (typeof error === "string" && error.trim()) return error;
  if (status === 413) return "Too large to send.";
  return `The service refused it (error ${status}).`;
}

export const forAccount = (items: OutboxItem[], account: string) => items.filter((i) => i.account === account);

// A part is written only for the item it waits for, and goes with it. A
// delete's note snapshot and a record's note delete are parts of the delete.
const PARTS = new Set<ItemKind>([
  "record-tag",
  "record-note",
  "record-sync",
  "note-snapshot",
  "record-note-delete",
]);

// What goes when the item it waits for is discarded: a record's parts, and
// a board's title and save while its create is queued, and edits and
// deletes that were made to a record still waiting to be made.
const FOLLOWERS = new Set<ItemKind>([
  ...PARTS,
  "board-title",
  "board-save",
  "note-edit",
  "note-archive",
  "note-pin",
  "note-page",
  "note-delete",
  "note-snapshot",
  "record-edit",
  "record-delete",
  "record-note-delete",
  "record-tag-change",
  "record-share-paid",
  "kanban-board",
  "kanban-board-title",
  "kanban-board-cadence",
  "kanban-board-default",
  "kanban-week-edit",
  "kanban-board-delete",
  "kanban-column",
  "kanban-column-edit",
  "kanban-column-move",
  "kanban-column-delete",
  "kanban-card",
  "kanban-card-edit",
  "kanban-card-move",
  "kanban-card-delete",
  "kanban-card-transfer",
  "kanban-label",
  "kanban-label-edit",
  "kanban-label-delete",
  "kanban-card-label",
  "kanban-card-blocker",
  "kanban-reminder",
  "kanban-reminder-edit",
  "kanban-reminder-delete",
  "quest-edit",
  "quest-day",
  "quest-delete",
]);

// partsOf lists the parts that go with item (a record's tags, note and
// sync), and theirs, so discarding a record leaves no note for nothing.
// Other items that wait for it (a reply) stay.
export function partsOf(items: OutboxItem[], item: OutboxItem): OutboxItem[] {
  const out: OutboxItem[] = [];
  const walk = (id: string) => {
    for (const i of items) {
      if (FOLLOWERS.has(i.kind) && i.after.includes(id) && !out.includes(i)) {
        out.push(i);
        walk(i.id);
      }
    }
  };
  walk(item.id);
  return out;
}

// primary lists the items the owner made, leaving out the parts that go
// with them while they wait: what the queue counts and lists. A refused
// part shows, so it can be retried or discarded.
export const primary = (items: OutboxItem[]) => items.filter((i) => !PARTS.has(i.kind) || i.state === "refused");

// sameItem tells whether stored is still the very item that was sent: a
// board keeps one save under one key, and a newer one may have replaced
// it while the older was on its way.
export const sameItem = (stored: OutboxItem | undefined, sent: OutboxItem) =>
  !!stored && stored.made_at === sent.made_at && stored.seq === sent.seq;

// undoOfCreate is the delete that takes back a create the owner discarded
// while it was already on its way: it landed, so it is deleted again,
// after anything else queued. Every create here is a POST carrying the
// record's id, deleted at the same path plus that id.
export function undoOfCreate(item: OutboxItem, now: Date, unique: string): OutboxItem | undefined {
  const id = (item.body as { id?: unknown } | null)?.id;
  if (item.method !== "POST" || typeof id !== "string" || !id) return undefined;
  const key = `${id}:undo:${unique}`;
  return {
    key: outboxKey(item.account, key),
    id: key,
    account: item.account,
    kind: "undo-create",
    method: "DELETE",
    path: `${item.path}/${id}`,
    body: {},
    after: [],
    made_at: now.toISOString(),
    seq: 0,
    state: "waiting",
    attempts: 0,
  };
}
