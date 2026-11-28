import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { createStore, del, entries, get, set } from "idb-keyval";
import { useAuth } from "@/contexts/auth-context";
import { apiBaseUrl } from "@/lib/api";
import { appendNote, feedKey, isFeedData, replaceNote, type FeedData } from "@/lib/feed";
import {
  type OutboxItem,
  forAccount,
  ordered,
  outcomeOf,
  refusalReason,
  sendable,
  withFailure,
} from "@/lib/outbox";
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

// sent applies what coreban confirmed to every Feed view that shows plain
// notes, so the note doesn't blink out between leaving the queue and the
// next read.
function sent(queryClient: QueryClient, item: OutboxItem, answer: unknown) {
  if (item.kind !== "note" || !answer || typeof answer !== "object") return;
  const note = answer as Note;
  queryClient.setQueriesData<FeedData>(
    {
      queryKey: feedKey,
      predicate: (q) =>
        isFeedData(q.state.data) && (q.queryKey[feedKey.length] === "all" || q.queryKey[feedKey.length] === "notes"),
    },
    (d) => {
      if (!d) return d;
      const has = d.pages.some((p) => p.notes.some((n) => n.id === note.id));
      return has ? replaceNote(d, note) : appendNote(d, note);
    },
  );
}

interface Outbox {
  // This account's items, in the order they were made.
  items: OutboxItem[];
  // Whether this account can queue: demo guests can't.
  enabled: boolean;
  enqueue(item: OutboxItem): Promise<void>;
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
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const asked = useRef(false);
  const [confirming, setConfirming] = useState<((stay: boolean) => void) | null>(null);

  const reload = useCallback(async () => {
    setItems(account ? await loadItems(account) : []);
  }, [account]);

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
        let res: Response | undefined;
        try {
          res = await fetch(`${apiBaseUrl}${next.path}`, {
            method: next.method,
            headers: { "Content-Type": "application/json" },
            credentials: "include",
            body: JSON.stringify(next.body),
          });
        } catch {
          res = undefined;
        }
        const outcome = outcomeOf(res?.status);
        if (outcome === "signed-out") return;
        // Discarded while it was on its way: nothing to mark.
        const still = await get(next.key, db).catch(() => undefined);
        if (outcome === "sent") {
          const answer = await res!.json().catch(() => null);
          sent(queryClient, next, answer);
          // A delete that fails would send the same item again at once:
          // stop, and let the next wake try.
          const gone = await del(next.key, db).then(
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
          const body = await res!.json().catch(() => null);
          await set(next.key, withFailure(next, "refused", now, refusalReason(res!.status, body)), db).catch(() => {});
        } else {
          await set(next.key, withFailure(next, "retry", now), db).catch(() => {});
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
  }, [account, queryClient, reload]);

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

  const enqueue = useCallback(
    async (item: OutboxItem) => {
      // Written before it shows: once the owner sees it, it is kept.
      await set(item.key, item, db);
      setItems((all) => ordered([...all.filter((i) => i.key !== item.key), item]));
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

  const retry = useCallback(
    async (key: string) => {
      const item = (await get(key, db).catch(() => undefined)) as OutboxItem | undefined;
      if (!item) return;
      const { reason: _, retry_at: __, ...rest } = item;
      await set(key, { ...rest, state: "waiting", attempts: 0 }, db).catch(() => {});
      await reload();
      announce();
      void run();
    },
    [reload, run],
  );

  const discard = useCallback(
    async (key: string) => {
      await del(key, db).catch(() => {});
      await reload();
      announce();
      void run();
    },
    [reload, run],
  );

  const signOut = useCallback(async () => {
    const waiting = account ? (await loadItems(account)).length : 0;
    if (waiting > 0) {
      const stay = await new Promise<boolean>((resolve) => setConfirming(() => resolve));
      setConfirming(null);
      if (stay) return false;
    }
    await logout();
    // Not awaited: signing out resolves as it did before the queue, so
    // the sign-in page still learns where the owner signed out from.
    if (account) {
      void loadItems(account)
        .then((mine) => Promise.all([...mine.map((i) => del(i.key, db)), del(CURRENT, db)]))
        .catch(() => {})
        .then(announce);
    }
    return true;
  }, [account, logout]);

  const value = useMemo<Outbox>(
    () => ({ items, enabled: !!account, enqueue, retry, discard, signOut }),
    [items, account, enqueue, retry, discard, signOut],
  );
  const count = items.length;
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
  enabled: false,
  enqueue: async () => {},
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
