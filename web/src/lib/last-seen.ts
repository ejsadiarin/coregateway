// Last-seen data (CONTEXT "Offline", ADR-0009 decisions 6 and 7): what each
// page last loaded, React Query's cache kept in IndexedDB per account, so a
// page shows it with no connection. A fresh load replaces it; there is no age
// limit; signing out clears it.
import type { PersistedClient, Persister } from "@tanstack/react-query-persist-client";
import { feedKey, isFeedData } from "@/lib/feed";
import type { User } from "@/types/api";

// Bump when a release changes the shape of any data kept here: every
// device then drops what it saved and starts from fresh loads.
// "2": alert settings gained quests (coregateway#212) without a bump, and a
// kept copy without them broke Settings (coregateway#235).
export const LAST_SEEN_VERSION = "2";

// How many of the Feed's pages are kept, newest first: the ones it opens on,
// not every page ever scrolled back to.
export const FEED_PAGES_KEPT = 3;

// How many keys one query family keeps: the last ten budget list pages, the
// last ten months of Feed days, and so on. The newest read of each key stays.
export const LAST_SEEN_PER_FAMILY = 10;

// How many Draw board previews are kept, newest first: the cards a device
// last showed (coredraw ADR-0002). They share one family across boards, so
// they can't crowd out the pages' own data.
export const PREVIEWS_KEPT = 24;
const PREVIEWS = JSON.stringify(["draw", "previews"]);
// How many link previews (YouTube and Reddit cards under notes) are kept,
// newest first, in one family of their own.
export const LINK_PREVIEWS_KEPT = 60;
const LINK_PREVIEWS = JSON.stringify(["links", "preview"]);

// The most an account's last-seen data may take, in bytes of its data. Past
// it, the oldest reads go first.
export const LAST_SEEN_MAX_BYTES = 5 * 1024 * 1024;

// Where an account's last-seen data lives in IndexedDB.
export const lastSeenKey = (userId: string) => `last-seen:${userId}`;

// Reads that are never kept on the device: admin data (the users and the
// backups), which only an admin may see and which needs a connection anyway; and
// the weather, which keeps its own last answer for a while (lib/weather).
const NEVER_KEPT = new Set(["users", "backups", "weather"]);

// Reads every device keeps whatever else it drops: the budget categories
// and tags, which a record made offline is picked from. They are small and
// rarely change, so they are never what a page gives way to.
export function alwaysKept(queryKey: readonly unknown[]): boolean {
  if (queryKey[0] !== "budget" || queryKey.length !== 3) return false;
  if (queryKey[1] === "categories") return queryKey[2] === "expense" || queryKey[2] === "income";
  return queryKey[1] === "tags" && queryKey[2] === "list";
}

const startsWith = (key: readonly unknown[], prefix: readonly unknown[]) => prefix.every((p, i) => key[i] === p);

// keepsLastSeen says whether a read is kept as last-seen data. A Feed search
// is not: offline, search runs over the Feed's own saved pages instead. Nor
// are the Feed's budget batches (its view's key, then "budget"): restored,
// they would show a record as it was, as if read just now, and be
// remembered that way; offline the Feed fills its budget notes from what
// it last showed (recordsFromShown).
export function keepsLastSeen(queryKey: readonly unknown[]): boolean {
  if (NEVER_KEPT.has(queryKey[0] as string)) return false;
  // A journal search is a read of its own; offline the list is searched.
  if (queryKey[0] === "journal") {
    return !(queryKey[1] === "entries" && queryKey[2] !== "") && queryKey[1] !== "conflict" && queryKey[1] !== "moved";
  }
  if (!startsWith(queryKey, feedKey)) return true;
  return queryKey[feedKey.length] !== "search" && queryKey[feedKey.length + 2] !== "budget";
}

// familyOf groups reads that differ only by page, date or filter, so each
// family keeps its most recent keys rather than growing without end. A
// Feed view keeps its pages as one query (trimForStorage), so its family is
// just the view; Feed days keep one key per month.
export function familyOf(queryKey: readonly unknown[]): string {
  if (queryKey[0] === "draw" && queryKey[1] === "board" && queryKey[3] === "preview") return PREVIEWS;
  if (queryKey[0] === "links" && queryKey[1] === "preview") return LINK_PREVIEWS;
  if (startsWith(queryKey, feedKey)) return JSON.stringify([...feedKey, String(queryKey[feedKey.length])]);
  if (queryKey[0] === "budget") {
    const list = queryKey.indexOf("list");
    // A list's pages share the filters they were read with.
    if (list >= 0) return JSON.stringify(queryKey.slice(0, list + 2));
    return JSON.stringify(queryKey.slice(0, 3));
  }
  // Journal entries share one family: the last ten opened stay.
  if (queryKey[0] === "journal") return JSON.stringify(queryKey.slice(0, 2));
  if (queryKey[0] === "kanban") {
    // Each board is a page of its own; the reminders share one family.
    return JSON.stringify(queryKey[1] === "board" ? queryKey.slice(0, 3) : ["kanban", String(queryKey[1])]);
  }
  return JSON.stringify(queryKey.slice(0, 3));
}

// The shape queriesToDrop needs from a query, cached or persisted.
export interface StoredQuery {
  queryKey: readonly unknown[];
  queryHash: string;
  state: { data: unknown; dataUpdatedAt: number };
}

const bytesOf = (q: StoredQuery) => {
  try {
    return new TextEncoder().encode(JSON.stringify(q.state.data) ?? "").length;
  } catch {
    return 0;
  }
};

// queriesToDrop names the queries past their family's ten (the previews'
// PREVIEWS_KEPT) and past the account's size, by queryHash: the oldest
// reads go first, so what a page was last shown stays. The always-kept
// reads are never named. The same rule bounds the cache in memory and the
// copy on the device.
export function queriesToDrop(queries: StoredQuery[]): Set<string> {
  const families = new Map<string, StoredQuery[]>();
  for (const q of queries) {
    if (alwaysKept(q.queryKey)) continue;
    const family = familyOf(q.queryKey);
    families.set(family, [...(families.get(family) ?? []), q]);
  }
  const drop = new Set<string>();
  for (const [name, family] of families) {
    const keep = name === PREVIEWS ? PREVIEWS_KEPT : name === LINK_PREVIEWS ? LINK_PREVIEWS_KEPT : LAST_SEEN_PER_FAMILY;
    if (family.length <= keep) continue;
    [...family]
      .sort((a, b) => b.state.dataUpdatedAt - a.state.dataUpdatedAt)
      .slice(keep)
      .forEach((q) => drop.add(q.queryHash));
  }

  const kept = queries.filter((q) => !drop.has(q.queryHash) && !alwaysKept(q.queryKey));
  let total = kept.reduce((n, q) => n + bytesOf(q), 0);
  for (const q of [...kept].sort((a, b) => a.state.dataUpdatedAt - b.state.dataUpdatedAt)) {
    if (total <= LAST_SEEN_MAX_BYTES) break;
    drop.add(q.queryHash);
    total -= bytesOf(q);
  }
  return drop;
}

// trimForStorage bounds what an account keeps on the device: each of the
// Feed's views to its newest FEED_PAGES_KEPT pages, then the families and
// total as queriesToDrop says.
export function trimForStorage(client: PersistedClient): PersistedClient {
  const queries = client.clientState.queries.map((q) => {
    const data = q.state.data;
    if (!startsWith(q.queryKey, feedKey) || !isFeedData(data) || data.pages.length <= FEED_PAGES_KEPT) return q;
    const trimmed = {
      pages: data.pages.slice(0, FEED_PAGES_KEPT),
      pageParams: data.pageParams.slice(0, FEED_PAGES_KEPT),
    };
    return { ...q, state: { ...q.state, data: trimmed } };
  });
  const drop = queriesToDrop(queries);
  return {
    ...client,
    clientState: { ...client.clientState, queries: queries.filter((q) => !drop.has(q.queryHash)) },
  };
}

// LastSeenStore is the key-value storage behind it: idb-keyval in the app,
// which keeps values by structured clone (the Feed's budget reads hold Maps).
export interface LastSeenStore {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown): Promise<void>;
  del(key: string): Promise<void>;
}

export interface LastSeenPersister extends Persister {
  // Write a waiting state now: the page is going away.
  flush(): void;
  // Stop writing for good and delete what was kept: signing out.
  close(): Promise<void>;
  // Stop writing but keep what was kept: the session ended (401), and the
  // same account signing in again gets it back.
  setAside(): void;
}

// createLastSeenPersister keeps one account's last-seen data, writing the
// latest state at most once per throttleMs. Storage that fails (full,
// blocked, a private window) only means nothing is kept.
export function createLastSeenPersister(userId: string, store: LastSeenStore, throttleMs = 1000): LastSeenPersister {
  const key = lastSeenKey(userId);
  let pending: PersistedClient | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let closed = false;

  const flush = () => {
    clearTimeout(timer);
    timer = undefined;
    const client = pending;
    pending = null;
    if (closed || !client) return;
    store.set(key, trimForStorage(client)).catch(() => {});
  };
  const drop = () => {
    clearTimeout(timer);
    timer = undefined;
    pending = null;
  };

  return {
    persistClient(client) {
      if (closed) return;
      pending = client;
      timer ??= setTimeout(flush, throttleMs);
    },
    flush,
    async restoreClient() {
      try {
        const client = (await store.get(key)) as PersistedClient | undefined;
        // Signed out meanwhile: nothing of the account may come back.
        return closed ? undefined : client;
      } catch {
        return undefined;
      }
    },
    async removeClient() {
      drop();
      await store.del(key).catch(() => {});
    },
    async close() {
      closed = true;
      drop();
      await store.del(key).catch(() => {});
    },
    setAside() {
      flush();
      closed = true;
    },
  };
}

// The account last signed in on this device, so a page opened offline knows
// whose last-seen data to show while the session can't be checked. Only the
// gateway answering decides who is signed in; this is never sent anywhere.
export const SIGNED_IN_KEY = "core.signed-in";

type KeyValue = Pick<Storage, "getItem" | "setItem" | "removeItem">;
const device = (): KeyValue | undefined => (typeof localStorage === "undefined" ? undefined : localStorage);

export function signedInOnDevice(storage = device()): User | null {
  try {
    const user = JSON.parse(storage?.getItem(SIGNED_IN_KEY) ?? "null");
    return typeof user?.id === "string" && user.id ? (user as User) : null;
  } catch {
    return null;
  }
}

export function rememberSignedIn(user: User, storage = device()): void {
  try {
    storage?.setItem(SIGNED_IN_KEY, JSON.stringify(user));
  } catch {
    // Storage full or blocked: offline, the app just can't open the account.
  }
}

// The account whose last-seen data is on this device, kept after its
// session ends (401) so that another account signing in deletes it. Only
// signing out forgets it.
export const LAST_ACCOUNT_KEY = "core.last-account";

export function lastAccountOnDevice(storage = device()): string | undefined {
  try {
    return storage?.getItem(LAST_ACCOUNT_KEY) || undefined;
  } catch {
    return undefined;
  }
}

export function rememberLastAccount(id: string, storage = device()): void {
  try {
    storage?.setItem(LAST_ACCOUNT_KEY, id);
  } catch {
    // Storage full or blocked: nothing was kept for the account either.
  }
}

export function forgetLastAccount(storage = device()): void {
  try {
    storage?.removeItem(LAST_ACCOUNT_KEY);
  } catch {
    // Blocked storage holds nothing to forget.
  }
}

export function forgetSignedIn(storage = device()): void {
  try {
    storage?.removeItem(SIGNED_IN_KEY);
  } catch {
    // Blocked storage holds nothing to forget.
  }
}
