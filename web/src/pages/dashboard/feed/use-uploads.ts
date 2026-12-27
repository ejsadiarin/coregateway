import { useCallback, useEffect, useRef, useState } from "react";
import { type AttachmentKind, planFile, prepare, roomFor } from "@/lib/attachments";
import { type QueuedFile, queuedFile } from "@/lib/outbox-files";
import { newId } from "@/lib/new-id";

// A file picked for the next note, from the moment it is picked until the
// note is queued (ADR-0009): it is prepared on the device at once, offline
// too, and uploads with its note from the Outbox queue.
export interface PendingFile {
  key: string;
  file: File;
  kind: AttachmentKind;
  // An object URL to show it in the tray: the image, or a video's poster;
  // a file shows its name instead.
  preview?: string;
  status: "preparing" | "ready" | "failed";
  error?: string;
  // Whether Retry can help: a refused file only goes with Remove.
  retryable: boolean;
  // What is queued with the note once it is ready.
  prepared?: QueuedFile;
}

let nextKey = 0;

// useUploads holds the files picked for the next note and prepares each
// (WebP, a poster frame) as soon as it is picked. One that couldn't be
// prepared stays with Retry and Remove. Leaving the Feed frees every
// preview. An admin may attach larger files.
export function useUploads(admin: boolean) {
  const [files, setFiles] = useState<PendingFile[]>([]);
  // Keys still in the tray: a file removed while preparing stays out.
  const live = useRef(new Set<string>());
  const previews = useRef(new Map<string, string>());

  const patch = useCallback(
    (key: string, p: Partial<PendingFile>) => setFiles((fs) => fs.map((f) => (f.key === key ? { ...f, ...p } : f))),
    [],
  );

  const showing = (key: string, blob: Blob) => {
    const url = URL.createObjectURL(blob);
    const old = previews.current.get(key);
    if (old) URL.revokeObjectURL(old);
    previews.current.set(key, url);
    return url;
  };

  // drop forgets files by key.
  const drop = useCallback((keys: Iterable<string>) => {
    for (const key of keys) {
      live.current.delete(key);
      const preview = previews.current.get(key);
      if (preview) URL.revokeObjectURL(preview);
      previews.current.delete(key);
    }
  }, []);

  const start = useCallback(
    (f: PendingFile) => {
      patch(f.key, { status: "preparing", error: undefined });
      prepare(f.file, admin).then(
        (p) => {
          if (!live.current.has(f.key)) return;
          // The attachment's id is picked now, and kept through a resend.
          const prepared = queuedFile(f.prepared?.id ?? newId(), f.file.name, p);
          const preview = !f.preview && p.poster ? showing(f.key, p.poster) : f.preview;
          patch(f.key, { status: "ready", prepared, preview });
        },
        (err: unknown) => {
          if (!live.current.has(f.key)) return;
          patch(f.key, { status: "failed", error: err instanceof Error ? err.message : "Couldn't prepare this file" });
        },
      );
    },
    [patch, admin],
  );

  // add takes picked files, up to the note's limit; it says how many it
  // left out.
  const add = (picked: File[]): number => {
    const { take, dropped } = roomFor(files.length, picked.length);
    const added = picked.slice(0, take).map((file): PendingFile => {
      const plan = planFile(file, admin);
      const kind: AttachmentKind =
        plan.action === "keep"
          ? plan.kind
          : plan.action === "encode" || file.type.startsWith("image/")
            ? "image"
            : file.type.startsWith("video/")
              ? "video"
              : "file";
      const key = `f${nextKey++}`;
      live.current.add(key);
      const preview = kind === "image" && plan.action !== "refuse" ? showing(key, file) : undefined;
      return plan.action === "refuse"
        ? { key, file, kind, status: "failed", error: plan.reason, retryable: false }
        : { key, file, kind, preview, status: "preparing", retryable: true };
    });
    setFiles((fs) => [...fs, ...added]);
    added.filter((f) => f.retryable).forEach(start);
    return dropped;
  };

  // restore puts a queued note's files back in the tray, for Edit, after
  // any picked meanwhile: each is ready as it was prepared, and one that
  // was refused says why.
  const restore = (queued: QueuedFile[]) => {
    if (queued.length === 0) return;
    setFiles((fs) => [
      ...fs,
      ...queued.map((q): PendingFile => {
        const key = `f${nextKey++}`;
        live.current.add(key);
        const shown = q.kind === "video" ? q.poster : q.kind === "image" ? q.blob : undefined;
        const file = new File([q.blob], q.name, { type: q.content_type });
        return {
          key,
          file,
          kind: q.kind,
          preview: shown && showing(key, shown),
          status: q.reason ? "failed" : "ready",
          error: q.reason,
          retryable: true,
          prepared: q,
        };
      }),
    ]);
  };

  const remove = (key: string) => {
    drop([key]);
    setFiles((fs) => fs.filter((x) => x.key !== key));
  };

  const retry = (key: string) => {
    const f = files.find((x) => x.key === key);
    if (!f?.retryable || f.status !== "failed") return;
    // A file back from the queue is prepared already: Retry sends it as
    // it is (the owner may have made room since).
    if (f.prepared) patch(key, { status: "ready", error: undefined });
    else start(f);
  };

  // posted takes the files of a note just queued out of the tray, leaving
  // any picked since.
  const posted = (keys: string[]) => {
    drop(keys);
    setFiles((fs) => fs.filter((f) => !keys.includes(f.key)));
  };

  // Leaving the Feed: free every preview, and forget files still being
  // prepared so they make none.
  useEffect(() => {
    const shown = previews.current;
    const preparing = live.current;
    return () => drop(new Set([...shown.keys(), ...preparing]));
  }, [drop]);

  const ready = files.length > 0 && files.every((f) => f.status === "ready");
  // What a note queued now carries: the tray's keys and its prepared files.
  const sending = ready ? { keys: files.map((f) => f.key), files: files.map((f) => f.prepared!) } : null;
  return { files, add, restore, remove, retry, posted, ready, sending };
}
