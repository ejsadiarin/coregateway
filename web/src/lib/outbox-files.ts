import type { AttachmentKind, Prepared } from "@/lib/attachments";
import { type OutboxItem, outcomeOf, refusalReason } from "@/lib/outbox";

// A note's photos, videos and files in the Outbox queue (ADR-0009, coreban
// ADR-0004): prepared when picked, offline too, and kept as blobs with the
// queued note in IndexedDB. Sending the note first reserves each file
// under the id the web picked, uploads it, and only then posts the note.
// The service worker can't replay this as one request, so it leaves such
// notes to the tab (public/sw.js).

export const ATTACHMENTS_PATH = "/api/coreban/attachments";

export interface QueuedFile {
  // The attachment id the web picked, sent with its reservation.
  id: string;
  // The picked file's name, to say which one was refused; a file (kind
  // "file") keeps it in coreban too.
  name: string;
  kind: AttachmentKind;
  content_type: string;
  blob: Blob;
  width?: number;
  height?: number;
  poster?: Blob;
  // Set once its file (and poster) is in the bucket, so a resend doesn't
  // upload it again.
  uploaded?: boolean;
  // Why coreban or the bucket refused it.
  reason?: string;
}

export const queuedFile = (id: string, name: string, p: Prepared): QueuedFile => ({
  id,
  name,
  kind: p.kind,
  content_type: p.contentType,
  blob: p.blob,
  ...(p.width !== undefined && { width: p.width }),
  ...(p.height !== undefined && { height: p.height }),
  ...(p.poster && { poster: p.poster }),
});

// reservationBody is what coreban is told about a file to reserve it.
export const reservationBody = (f: QueuedFile) => ({
  id: f.id,
  kind: f.kind,
  content_type: f.content_type,
  size: f.blob.size,
  width: f.width,
  height: f.height,
  poster: f.poster ? { size: f.poster.size } : undefined,
  name: f.kind === "file" ? f.name : undefined,
});

interface Link {
  url: string;
  method: string;
  headers: Record<string, string>;
}

// What sending needs from the outside: status undefined is a network
// error. save keeps an item's progress on the device.
export interface FileIO {
  reserve(body: ReturnType<typeof reservationBody>): Promise<{ status?: number; body?: unknown }>;
  // put uploads a blob; progress hears the bytes sent so far.
  put(link: Link, blob: Blob, progress?: (sent: number) => void): Promise<number | undefined>;
  save(item: OutboxItem): Promise<void>;
  // report tells the views how many bytes of the item have gone up.
  report?(bytes: number): void;
}

export type FilesSent =
  { ok: true; item: OutboxItem } | { ok: false; item: OutboxItem; status?: number; body?: unknown; file: string };

// sendFiles reserves and uploads, in order, each file of a queued note,
// and stops at the first that doesn't go. Every file is reserved again on
// each send: a resend gets its reservation back (and the upload is skipped
// when it is already up), or coreban has cleared it and it goes up again.
export async function sendFiles(item: OutboxItem, io: FileIO): Promise<FilesSent> {
  let current = item;
  // The bytes of the files already finished, so progress is the whole note's.
  let before = 0;
  for (const f of item.files ?? []) {
    const fail = (status: number | undefined, body?: unknown): FilesSent => ({
      ok: false,
      item: current,
      status,
      body,
      file: f.id,
    });
    const r = await io.reserve(reservationBody(f));
    if (outcomeOf(r.status) !== "sent") return fail(r.status, r.body);
    const res = (r.body ?? {}) as { posted?: boolean; upload?: Link; poster_upload?: Link };
    const kept = r.status === 200 && f.uploaded;
    if (!res.posted && !kept) {
      if (!res.upload) return fail(502);
      const links: [Link, Blob][] = [[res.upload, f.blob]];
      if (f.poster && res.poster_upload) links.push([res.poster_upload, f.poster]);
      for (let i = 0; i < links.length; i++) {
        const [link, blob] = links[i];
        // Only the file itself counts toward the note's bytes; its poster
        // is part of the same upload.
        const status = await io.put(link, blob, i === 0 ? (sent) => io.report?.(before + sent) : undefined);
        // A signed link the bucket turned down (a clock off, a link gone
        // stale) is tried again with a fresh one, not refused for good. It is
        // an answer all the same: 502, so the queue doesn't take its services
        // for unreachable, with why, for the item to say (coregateway#283, F11).
        const outcome = outcomeOf(status);
        if (outcome === "refused" || outcome === "signed-out") return fail(502, { error: `The photo storage refused it (${status}).` });
        if (outcome !== "sent") return fail(status);
      }
    }
    if (!f.uploaded) {
      current = { ...current, files: current.files?.map((x) => (x.id === f.id ? { ...x, uploaded: true } : x)) };
      await io.save(current);
    }
    before += f.blob.size;
  }
  return { ok: true, item: current };
}

// uploadProgress is how much of a queued note's files has gone up: the
// bytes reported for its current upload, or the files already uploaded.
export function uploadProgress(item: OutboxItem, reported?: number): { done: number; total: number } {
  const total = (item.files ?? []).reduce((n, f) => n + f.blob.size, 0);
  const finished = (item.files ?? []).reduce((n, f) => n + (f.uploaded ? f.blob.size : 0), 0);
  const done = Math.min(total, reported ?? finished);
  return { done, total };
}

// refusedFile is a note whose file was refused: couldn't send, saying
// which file and why, so Edit can drop it.
export function refusedFile(item: OutboxItem, fileId: string, status: number, body: unknown): OutboxItem {
  const reason = refusalReason(status, body);
  const file = item.files?.find((f) => f.id === fileId);
  const { retry_at: _, ...rest } = item;
  return {
    ...rest,
    state: "refused",
    reason: file ? `${file.name}: ${reason}` : reason,
    files: item.files?.map((f) => (f.id === fileId ? { ...f, reason } : f)),
  };
}

export const withoutReasons = (files: QueuedFile[]) => files.map(({ reason: _, ...f }) => f);
