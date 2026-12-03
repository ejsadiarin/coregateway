import type { Note } from "@/types/feed";
import type { Attachment } from "@/lib/attachments";
import { type OutboxItem, outboxKey } from "@/lib/outbox";
import { type QueuedFile, withoutReasons } from "@/lib/outbox-files";

// Feed notes through the Outbox queue (ADR-0009): a note is posted with
// the id the web picked and when it was written (coreban ADR-0007), and
// shows in the Feed, waiting to send, until coreban has it.

export const NOTES_PATH = "/api/coreban/notes";

interface NoteBody {
  id: string;
  text: string;
  posted_at: string;
  reply_to?: string;
  attachments?: string[];
}

// noteItem is the queued post of a plain note, with any photos and videos
// it carries (files). A reply to a note still in the queue (queued) waits
// for it.
export function noteItem({
  account,
  id,
  text,
  replyTo,
  now,
  seq,
  queued,
  files,
}: {
  account: string;
  id: string;
  text: string;
  replyTo?: string;
  now: Date;
  seq: number;
  queued: Set<string>;
  files?: QueuedFile[];
}): OutboxItem {
  const at = now.toISOString();
  const body: NoteBody = { id, text, posted_at: at, ...(replyTo && { reply_to: replyTo }) };
  return withFiles(
    {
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
    },
    files ?? [],
  );
}

// withFiles is item carrying files, named in the note as its attachments.
function withFiles(item: OutboxItem, files: QueuedFile[]): OutboxItem {
  const { attachments: _, ...body } = item.body as NoteBody;
  const { files: __, ...rest } = item;
  if (files.length === 0) return { ...rest, body };
  return { ...rest, body: { ...body, attachments: files.map((f) => f.id) }, files: withoutReasons(files) };
}

export const noteBody = (item: OutboxItem) => item.body as NoteBody;

// nextSeq orders items made in the same millisecond, in this page's
// lifetime; made_at orders the rest.
let seq = 0;
export const nextSeq = () => seq++;

// reworded is a couldn't send note with new text, and the files the owner
// kept (when given), waiting to send again under the same id, in the same
// place.
export function reworded(item: OutboxItem, text: string, files?: QueuedFile[]): OutboxItem {
  const { reason: _, retry_at: __, ...rest } = item;
  const again: OutboxItem = { ...rest, body: { ...noteBody(item), text }, state: "waiting", attempts: 0 };
  return withFiles(again, files ?? item.files ?? []);
}

// FileUrls says where a queued file shows from on this device.
export type FileUrls = (f: QueuedFile) => { url?: string; poster_url?: string };

// fileName is what a queued file downloads as: its picked name, with the
// extension of what it became (a photo re-encoded to WebP).
const fileName = (f: QueuedFile) =>
  f.content_type === "image/webp" && !/\.webp$/i.test(f.name) ? `${f.name.replace(/\.[^./]*$/, "")}.webp` : f.name;

const queuedAttachment = (f: QueuedFile, urls?: FileUrls): Attachment => {
  const at = urls?.(f) ?? {};
  return {
    id: f.id,
    kind: f.kind,
    content_type: f.content_type,
    size: f.blob.size,
    ...(f.width !== undefined && { width: f.width }),
    ...(f.height !== undefined && { height: f.height }),
    filename: fileName(f),
    ...(at.url && { url: at.url }),
    ...(at.poster_url && { poster_url: at.poster_url }),
  };
};

// queuedNote is the note a queued post will be, as the Feed shows it in
// the meantime, its files from the device (urls); answered is the note it
// replies to, as the Feed has it.
export function queuedNote(item: OutboxItem, answered?: Note, urls?: FileUrls): Note {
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
    ...(item.files?.length && { attachments: item.files.map((f) => queuedAttachment(f, urls)) }),
  };
}

// queuedNotes are the queued posts as the Feed shows them, each reply
// quoting its note whether coreban has it (served) or it is queued too.
// edits are the queued changes to notes: an edit's new text, archive or
// pin shows on the waiting note, and a delete drops it (coregateway#96).
export function queuedNotes(items: OutboxItem[], served: Note[], urls?: FileUrls, edits: OutboxItem[] = []): Note[] {
  const byId = new Map(served.map((n) => [n.id, n]));
  const latest = new Map<string, OutboxItem>();
  const pins = new Map<string, OutboxItem>();
  const deleted = new Set<string>();
  for (const e of edits) {
    const id = (e.shows as { note?: Note } | undefined)?.note?.id;
    if (!id) continue;
    if (e.kind === "note-delete") deleted.add(id);
    else if (e.kind === "note-pin") pins.set(id, e);
    else latest.set(id, e);
  }
  return items
    .filter((item) => !deleted.has(item.id))
    .map((item) => {
      const to = noteBody(item).reply_to;
      let note = queuedNote(item, to ? byId.get(to) : undefined, urls);
      const edit = latest.get(note.id);
      if (edit?.kind === "note-edit") note = { ...note, text: (edit.body as { text: string }).text };
      if (edit?.kind === "note-archive") {
        const archived = (edit.body as { archived: boolean }).archived;
        note = { ...note, archived_at: archived ? edit.made_at : null };
      }
      const pin = pins.get(note.id);
      if (pin) note = { ...note, pinned_at: (pin.body as { pinned: boolean }).pinned ? pin.made_at : null };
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
