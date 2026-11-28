import type { Note } from "@/types/feed";
import { type OutboxItem, outboxKey } from "@/lib/outbox";

// Feed notes through the Outbox queue (ADR-0009): a note is posted with
// the id the web picked and when it was written (coreban ADR-0007), and
// shows in the Feed, waiting to send, until coreban has it.

export const NOTES_PATH = "/api/coreban/notes";

interface NoteBody {
  id: string;
  text: string;
  posted_at: string;
  reply_to?: string;
}

// noteItem is the queued post of a plain note. A reply to a note still in
// the queue (queued) waits for it.
export function noteItem({
  account,
  id,
  text,
  replyTo,
  now,
  seq,
  queued,
}: {
  account: string;
  id: string;
  text: string;
  replyTo?: string;
  now: Date;
  seq: number;
  queued: Set<string>;
}): OutboxItem {
  const at = now.toISOString();
  const body: NoteBody = { id, text, posted_at: at, ...(replyTo && { reply_to: replyTo }) };
  return {
    key: outboxKey(account, id),
    id,
    account,
    kind: "note",
    method: "POST",
    path: NOTES_PATH,
    body,
    after: replyTo && queued.has(replyTo) ? [replyTo] : [],
    made_at: at,
    seq,
    state: "waiting",
    attempts: 0,
  };
}

export const noteBody = (item: OutboxItem) => item.body as NoteBody;

// nextSeq orders items made in the same millisecond, in this page's
// lifetime; made_at orders the rest.
let seq = 0;
export const nextSeq = () => seq++;

// reworded is a couldn't send note with new text, waiting to send again
// under the same id, in the same place.
export function reworded(item: OutboxItem, text: string): OutboxItem {
  const { reason: _, retry_at: __, ...rest } = item;
  return { ...rest, body: { ...noteBody(item), text }, state: "waiting", attempts: 0 };
}

// queuedNote is the note a queued post will be, as the Feed shows it in
// the meantime; answered is the note it replies to, as the Feed has it.
export function queuedNote(item: OutboxItem, answered?: Note): Note {
  const body = noteBody(item);
  return {
    id: body.id,
    text: body.text,
    link: null,
    archived_at: null,
    posted_at: body.posted_at,
    origin: "feed",
    reply_to: answered ? { deleted: false, note: { ...answered, reply_to: null } } : null,
    created_at: body.posted_at,
    updated_at: body.posted_at,
  };
}

// queuedNotes are the queued posts as the Feed shows them, each reply
// quoting its note whether coreban has it (served) or it is queued too.
export function queuedNotes(items: OutboxItem[], served: Note[]): Note[] {
  const byId = new Map(served.map((n) => [n.id, n]));
  return items.map((item) => {
    const to = noteBody(item).reply_to;
    const note = queuedNote(item, to ? byId.get(to) : undefined);
    byId.set(note.id, note);
    return note;
  });
}

// withQueued merges waiting notes into the Feed's, oldest first. Once
// coreban has a note the Feed's own copy shows instead. The Feed's order
// stands for notes posted at the same moment.
export function withQueued(notes: Note[], queued: Note[]): Note[] {
  const have = new Set(notes.map((n) => n.id));
  const extra = queued.filter((n) => !have.has(n.id));
  if (extra.length === 0) return notes;
  return [...notes, ...extra].sort((x, y) => Date.parse(x.posted_at) - Date.parse(y.posted_at));
}
