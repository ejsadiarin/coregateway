import { useSyncExternalStore } from "react";

// Deletes that can still be undone (coregateway#263). A deleted expense or
// income leaves every list at once, but nothing is sent until its Undo has
// gone, so undoing puts back the very same record: its rate, tags and shares
// untouched. Leaving the app sends them at once. Should the app die first, the
// record is simply still there: a lost delete is safe, a lost record isn't.

export const UNDO_MS = 6000;

const held = new Map<string, { commit: () => void; timer: ReturnType<typeof setTimeout> }>();
const listeners = new Set<() => void>();
let ids: ReadonlySet<string> = new Set();

function changed() {
  ids = new Set(held.keys());
  for (const l of listeners) l();
}

// send runs a held delete. The record stays hidden while commit works; it
// says when the lists no longer need it hidden, through releaseDelete.
function send(id: string) {
  const h = held.get(id);
  if (!h) return;
  clearTimeout(h.timer);
  h.commit();
}

export function holdDelete(id: string, commit: () => Promise<unknown>) {
  if (held.has(id)) return;
  let sent = false;
  const run = () => {
    if (sent) return;
    sent = true;
    void commit().finally(() => releaseDelete(id));
  };
  held.set(id, { commit: run, timer: setTimeout(() => send(id), UNDO_MS) });
  changed();
}

// releaseDelete shows the record again, if it still exists: an undo, or a
// delete that is done. An undo after it was sent changes nothing.
export function releaseDelete(id: string) {
  const h = held.get(id);
  if (!h) return;
  clearTimeout(h.timer);
  held.delete(id);
  changed();
}

export const sendHeldDeletes = () => [...held.keys()].forEach(send);

if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => document.visibilityState === "hidden" && sendHeldDeletes());
  window.addEventListener("pagehide", sendHeldDeletes);
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export const useHeldDeletes = () => useSyncExternalStore(subscribe, () => ids);
export const heldDeletes = () => ids;
