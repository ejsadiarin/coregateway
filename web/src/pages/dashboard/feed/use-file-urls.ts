import { useCallback, useEffect } from "react";
import type { OutboxItem } from "@/lib/outbox";
import type { QueuedFile } from "@/lib/outbox-files";
import type { FileUrls } from "@/lib/outbox-notes";

// Object URLs for the files of notes in the Outbox queue, so a waiting
// note shows its photos and videos from the device. Each file keeps one
// URL for as long as it is queued, across the queue's reloads; one leaves
// once its note has sent (the Feed then shows coreban's links) or is
// discarded. Kept outside the Feed so leaving and coming back reuses them.
const urls = new Map<string, { url: string; poster_url?: string }>();

export function useFileUrls(items: OutboxItem[]): FileUrls {
  useEffect(() => {
    const queued = new Set(items.flatMap((i) => i.files ?? []).map((f) => f.id));
    for (const [id, u] of urls) {
      if (queued.has(id)) continue;
      URL.revokeObjectURL(u.url);
      if (u.poster_url) URL.revokeObjectURL(u.poster_url);
      urls.delete(id);
    }
  }, [items]);
  return useCallback((f: QueuedFile) => {
    let u = urls.get(f.id);
    if (!u) {
      u = { url: URL.createObjectURL(f.blob), ...(f.poster && { poster_url: URL.createObjectURL(f.poster) }) };
      urls.set(f.id, u);
    }
    return u;
  }, []);
}
