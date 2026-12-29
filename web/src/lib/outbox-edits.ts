import type { Expense, Income } from "@/types/api";
import type { LedgerKind } from "@/lib/ledger";
import type { Note } from "@/types/feed";
import { outboxKey, type OutboxItem } from "@/lib/outbox";
import { NOTES_PATH } from "@/lib/outbox-notes";
import { recordsPath } from "@/lib/outbox-records";
import { newId } from "@/lib/new-id";

// Edits, archives and deletes through the Outbox queue (ADR-0009,
// coregateway#96): each write carries only the fields it changes, with the
// device time of the change, so an older edit from another device can't
// undo a newer one. A delete made offline goes after what it depends on
// (a record before its note), and an edit to a record deleted elsewhere
// stays in the queue as deleted on another device, with its content.

// EditShows is what a queued write shows beyond its request: the note or
// record as this device has it, for the queue's list and for a refusal
// that keeps the content to copy.
export interface EditShows {
  note?: Note;
  record?: Expense | Income;
  kind?: LedgerKind;
  tag?: { id: string; name: string; color?: string };
}

function item({
  account,
  id,
  op,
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
  id: string;
  op: string;
  kind: OutboxItem["kind"];
  method: OutboxItem["method"];
  path: string;
  body?: unknown;
  shows: EditShows;
  after: string[];
  now: Date;
  seq: number;
}): OutboxItem {
  // seq restarts with every page and tab, so a random part keeps two
  // writes to one record from sharing a key and replacing each other.
  const write = `${id}:${op}:${seq}:${newId()}`;
  return {
    key: outboxKey(account, write),
    id: write,
    account,
    kind,
    method,
    path,
    body: body ?? {},
    shows,
    after,
    made_at: now.toISOString(),
    seq,
    state: "waiting",
    attempts: 0,
  };
}

// noteTextItem is an edit of a note's text, from the text note shows. It
// waits for the note's create if that is still in the queue.
export function noteTextItem({
  account,
  note,
  text,
  now,
  seq,
}: {
  account: string;
  note: Note;
  text: string;
  now: Date;
  seq: number;
}): OutboxItem {
  const at = now.toISOString();
  return item({
    account,
    id: note.id,
    op: "text",
    kind: "note-edit",
    method: "PATCH",
    path: `${NOTES_PATH}/${note.id}`,
    // base is the text this edit started from: an edit made over a newer
    // one from elsewhere is merged with it, or kept as a conflict copy
    // (coreban#61).
    body: { text, base: note.text, edited_at: at },
    shows: { note: { ...note, text, updated_at: at } },
    after: [note.id],
    now,
    seq,
  });
}

// noteFrontItem is an edit of a page's properties (coreban#78), never of
// its text. postedAt is where a new date in them puts the note.
export function noteFrontItem({
  account,
  note,
  front,
  postedAt,
  now,
  seq,
}: {
  account: string;
  note: Note;
  front: string;
  postedAt: string;
  now: Date;
  seq: number;
}): OutboxItem {
  const at = now.toISOString();
  return item({
    account,
    id: note.id,
    op: "front",
    kind: "note-edit",
    method: "PATCH",
    path: `${NOTES_PATH}/${note.id}`,
    body: { front, edited_at: at },
    shows: { note: { ...note, front, posted_at: postedAt, updated_at: at } },
    after: [note.id],
    now,
    seq,
  });
}

// noteArchivedItem archives or restores a note. after names what it must
// wait for: its own create, and a record's delete when it archives one.
export function noteArchivedItem({
  account,
  note,
  archived,
  now,
  seq,
  after = [note.id],
}: {
  account: string;
  note: Note;
  archived: boolean;
  now: Date;
  seq: number;
  after?: string[];
}): OutboxItem {
  const at = now.toISOString();
  return item({
    account,
    id: note.id,
    op: archived ? "archive" : "restore",
    kind: "note-archive",
    method: "PATCH",
    path: `${NOTES_PATH}/${note.id}`,
    body: { archived, edited_at: at },
    shows: { note: { ...note, archived_at: archived ? at : null, updated_at: at } },
    after,
    now,
    seq,
  });
}

// notePinnedItem pins or unpins a note, after its create if that is still
// in the queue.
export function notePinnedItem({
  account,
  note,
  pinned,
  now,
  seq,
}: {
  account: string;
  note: Note;
  pinned: boolean;
  now: Date;
  seq: number;
}): OutboxItem {
  const at = now.toISOString();
  return item({
    account,
    id: note.id,
    op: pinned ? "pin" : "unpin",
    kind: "note-pin",
    method: "PATCH",
    path: `${NOTES_PATH}/${note.id}`,
    body: { pinned, edited_at: at },
    shows: { note: { ...note, pinned_at: pinned ? (note.pinned_at ?? at) : null, updated_at: at } },
    after: [note.id],
    now,
    seq,
  });
}

// notePageItem makes a note a page, or a plain note again, after its
// create if that is still in the queue. text, when given, is set in the
// same edit: a page may hold more than a note (coreban#53), so a draft
// too long for a note posts its start and becomes a page with all of it.
export function notePageItem({
  account,
  note,
  page,
  text,
  now,
  seq,
}: {
  account: string;
  note: Note;
  page: boolean;
  text?: string;
  now: Date;
  seq: number;
}): OutboxItem {
  const at = now.toISOString();
  return item({
    account,
    id: note.id,
    op: page ? "page" : "unpage",
    kind: "note-page",
    method: "PATCH",
    path: `${NOTES_PATH}/${note.id}`,
    body: { page, ...(text !== undefined && { text, base: note.text }), edited_at: at },
    shows: {
      note: {
        ...note,
        ...(text !== undefined && { text }),
        page_made_at: page ? (note.page_made_at ?? at) : null,
        updated_at: at,
      },
    },
    after: [note.id],
    now,
    seq,
  });
}

// noteDeletedItem permanently deletes a note.
export function noteDeletedItem({
  account,
  note,
  now,
  seq,
}: {
  account: string;
  note: Note;
  now: Date;
  seq: number;
}): OutboxItem {
  return item({
    account,
    id: note.id,
    op: "delete",
    kind: "note-delete",
    method: "DELETE",
    path: `${NOTES_PATH}/${note.id}`,
    shows: { note },
    after: [note.id],
    now,
    seq,
  });
}

// noteSnapshotItem keeps what a deleted record last showed on its note
// (coreban ADR-0003), after the record's own delete.
export function noteSnapshotItem({
  account,
  note,
  snapshot,
  now,
  seq,
  after,
}: {
  account: string;
  note: Note;
  snapshot: Expense | Income;
  now: Date;
  seq: number;
  after: string[];
}): OutboxItem {
  const at = now.toISOString();
  return item({
    account,
    id: note.id,
    op: "snapshot",
    kind: "note-snapshot",
    method: "PATCH",
    path: `${NOTES_PATH}/${note.id}`,
    body: { snapshot, edited_at: at },
    shows: { note },
    after,
    now,
    seq,
  });
}

// recordEditItem is an edit of an expense or income, already narrowed to
// the fields it changes. record is the record as this device now shows it.
export function recordEditItem({
  account,
  kind,
  changes,
  record,
  now,
  seq,
}: {
  account: string;
  kind: LedgerKind;
  changes: Record<string, unknown>;
  record: Expense | Income;
  now: Date;
  seq: number;
}): OutboxItem {
  const at = now.toISOString();
  return item({
    account,
    id: record.id,
    op: "edit",
    kind: "record-edit",
    method: "PUT",
    path: `${recordsPath(kind)}/${record.id}`,
    body: { ...changes, edited_at: at },
    shows: { kind, record: { ...record, updated_at: at } },
    after: [record.id],
    now,
    seq,
  });
}

// recordDeletedItem deletes an expense or income. It waits for a create
// still in the queue with its id, if any.
export function recordDeletedItem({
  account,
  kind,
  record,
  now,
  seq,
}: {
  account: string;
  kind: LedgerKind;
  record: Expense | Income;
  now: Date;
  seq: number;
}): OutboxItem {
  return item({
    account,
    id: record.id,
    op: "delete",
    kind: "record-delete",
    method: "DELETE",
    path: `${recordsPath(kind)}/${record.id}`,
    shows: { kind, record },
    after: [record.id],
    now,
    seq,
  });
}

// recordTagItem adds (tagId) or removes a tag on an existing record. waits
// names a tag's own create, while that is still in the queue.
export function recordTagItem({
  account,
  kind,
  recordId,
  tagId,
  add,
  now,
  seq,
  waits = [],
}: {
  account: string;
  kind: LedgerKind;
  recordId: string;
  tagId: string;
  add: boolean;
  now: Date;
  seq: number;
  waits?: string[];
}): OutboxItem {
  return item({
    account,
    id: recordId,
    op: `${add ? "tag" : "untag"}:${tagId}`,
    kind: "record-tag-change",
    method: add ? "POST" : "DELETE",
    path: `${recordsPath(kind)}/${recordId}/tags${add ? "" : `/${tagId}`}`,
    body: add ? { tag_id: tagId } : {},
    shows: { kind },
    after: [recordId, ...waits],
    now,
    seq,
  });
}

// tagItem creates a tag with the web's id; the record links that use it
// wait for it (coregateway#104).
export function tagItem({
  account,
  id,
  name,
  color,
  now,
  seq,
}: {
  account: string;
  id: string;
  name: string;
  color?: string;
  now: Date;
  seq: number;
}): OutboxItem {
  // Its id is the tag's, so a record's tag link can wait for it.
  // corefinance answers a name the owner already has with that tag; only a
  // tab re-points the links waiting on it, so the service worker leaves the
  // create, and so what waits on it, alone.
  return {
    tab_only: true,
    key: outboxKey(account, id),
    id,
    account,
    kind: "tag",
    method: "POST",
    path: "/api/budget/tags",
    body: { id, name, ...(color && { color }) },
    shows: { tag: { id, name, ...(color && { color }) } },
    after: [],
    made_at: now.toISOString(),
    seq,
    state: "waiting",
    attempts: 0,
  };
}

// queueNewTags gives each tag picked in a save an id: a tag the owner has
// keeps its own; a new name gets the web's id and a queued create
// (coregateway#104). With waitFor (the record a save makes or edits) the
// create waits for it, so a save refused online takes its new tags back
// with it instead of leaving a tag nobody confirmed.
export function queueNewTags(
  tags: ({ id?: string; name: string } | undefined)[] | undefined,
  { account, now, seq, newId, waitFor }: { account: string; now: Date; seq: () => number; newId: () => string; waitFor?: string },
): { ids: string[]; items: OutboxItem[]; fresh: Set<string> } {
  const ids: string[] = [];
  const items: OutboxItem[] = [];
  const fresh = new Set<string>();
  for (const t of tags ?? []) {
    if (!t) continue;
    if (t.id) {
      ids.push(t.id);
      continue;
    }
    const id = newId();
    ids.push(id);
    fresh.add(id);
    const item = tagItem({ account, id, name: t.name, now, seq: seq() });
    items.push(waitFor ? { ...item, after: [waitFor] } : item);
  }
  return { ids, items, fresh };
}

// withQueuedTags adds the tags still waiting to be created to the owner's
// list, until corefinance lists them, so a tag made offline stays in the
// picker across a refresh or a reload.
export function withQueuedTags<T extends { id: string; name: string }>(tags: T[] | undefined, items: OutboxItem[]): T[] | undefined {
  const queued = items.flatMap((i) =>
    i.kind === "tag" && i.state === "waiting" ? [(i.shows as { tag: T } | undefined)?.tag].filter((t): t is T => !!t) : [],
  );
  if (queued.length === 0) return tags;
  const have = new Set((tags ?? []).map((t) => t.id));
  const extra = queued.filter((t) => !have.has(t.id));
  return extra.length === 0 ? tags : [...(tags ?? []), ...extra];
}

// recordNoteDeletedItem removes a deleted record's note, after the delete.
export function recordNoteDeletedItem({
  account,
  kind,
  record,
  now,
  seq,
  after,
}: {
  account: string;
  kind: LedgerKind;
  record: Expense | Income;
  now: Date;
  seq: number;
  after: string[];
}): OutboxItem {
  return item({
    account,
    id: record.id,
    op: "note-delete",
    kind: "record-note-delete",
    method: "DELETE",
    path: `${NOTES_PATH}/records/${kind}/${record.id}`,
    shows: { kind, record },
    after,
    now,
    seq,
  });
}

const notFields = new Set(["id", "edited_at", "created_at", "updated_at"]);

// same compares two field values: by JSON for arrays and objects, and by
// their text otherwise, so 250 and its API string "250" are no change.
function same(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (a === undefined || a === null || b === undefined || b === null) return false;
  if (typeof a === "object" || typeof b === "object") return JSON.stringify(a) === JSON.stringify(b);
  return String(a) === String(b);
}

// changedFields is the fields next changes from prev, and nothing else: a
// field next leaves out but prev had is sent as null, so a timed write
// clears it rather than leaving it (corefinance ADR-0004, coreban
// ADR-0007).
export function changedFields(
  next: Record<string, unknown>,
  prev: Record<string, unknown>,
): Record<string, unknown> {
  const keys = new Set([...Object.keys(next), ...Object.keys(prev)]);
  const out: Record<string, unknown> = {};
  for (const k of keys) {
    if (notFields.has(k)) continue;
    const a = next[k];
    const b = prev[k];
    if (same(a, b)) continue;
    out[k] = a === undefined ? null : a;
  }
  return out;
}

// repointTagWrites points the record links waiting on a tag made offline at
// the tag corefinance answered instead: the owner's tag of that name, made
// first on another device. The links no longer wait for the create.
export function repointTagWrites(items: OutboxItem[], oldId: string, newId: string): OutboxItem[] {
  return items
    .filter((i) => (i.kind === "record-tag" || i.kind === "record-tag-change") && namesTag(i, oldId))
    .map((i) => ({
      ...i,
      path: i.path.replace(`/tags/${oldId}`, `/tags/${newId}`),
      body: (i.body as { tag_id?: string } | undefined)?.tag_id === oldId ? { ...(i.body as object), tag_id: newId } : i.body,
      after: i.after.filter((a) => a !== oldId),
    }));
}

const namesTag = (i: OutboxItem, id: string) =>
  (i.body as { tag_id?: string } | undefined)?.tag_id === id || i.path.endsWith(`/tags/${id}`);
