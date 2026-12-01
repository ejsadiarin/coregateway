import { type OutboxItem, outboxKey } from "@/lib/outbox";
import type { Board, BoardSummary } from "@/types/draw";
import { SNAPSHOT_VERSION } from "@/lib/snapshot-version";
import type { BoardSaveBody } from "@/pages/dashboard/draw/scene-merge";

// Draw boards through the Outbox queue (ADR-0009, coredraw ADR-0001): a
// board is created with the id the web picked; its title and its saves
// carry when they were made, and wait for the board's create while it is
// queued. A board keeps one queued save and one queued title: a newer one
// replaces the older under the same key, since each holds the whole.

export const BOARDS_PATH = "/api/coredraw/boards";

// A board as last loaded or saved here, kept as last-seen data so it opens
// offline (ADR-0009).
export const boardKey = (id: string) => ["draw", "board", id];

// A board's preview, kept by the revision that brought it (coredraw
// ADR-0002); under boardKey, so it goes with the board.
export const previewsKey = (id: string) => [...boardKey(id), "preview"];
export const previewKey = (id: string, revision: number) => [...previewsKey(id), revision];

const base = (account: string, id: string, now: Date, seq: number) => ({
  key: outboxKey(account, id),
  id,
  account,
  made_at: now.toISOString(),
  seq,
  state: "waiting" as const,
  attempts: 0,
});

// boardCreateItem creates a board with the web's id.
export function boardCreateItem({
  account,
  id,
  title,
  now,
  seq,
}: {
  account: string;
  id: string;
  title: string;
  now: Date;
  seq: number;
}): OutboxItem {
  return {
    ...base(account, id, now, seq),
    kind: "board",
    method: "POST",
    path: BOARDS_PATH,
    body: { id, title, edited_at: now.toISOString() },
    after: [],
  };
}

// boardTitleItem renames a board; queued tells whether its create still
// waits.
export function boardTitleItem({
  account,
  id,
  title,
  now,
  seq,
  queued,
}: {
  account: string;
  id: string;
  title: string;
  now: Date;
  seq: number;
  queued: Set<string>;
}): OutboxItem {
  return {
    ...base(account, `${id}:title`, now, seq),
    kind: "board-title",
    method: "PATCH",
    path: `${BOARDS_PATH}/${id}`,
    body: { title, edited_at: now.toISOString() },
    after: queued.has(id) ? [id] : [],
  };
}

// boardSaveItem saves a board's scene and doc. A refused old revision is
// merged and saved again by the tab that sends it (scene-merge.ts), so
// the service worker leaves it alone (tab_only).
export function boardSaveItem({
  account,
  id,
  body,
  now,
  seq,
  queued,
  title,
}: {
  account: string;
  id: string;
  body: BoardSaveBody;
  now: Date;
  seq: number;
  queued: Set<string>;
  // What the board is called, for the queue list.
  title: string;
}): OutboxItem {
  return {
    ...base(account, `${id}:save`, now, seq),
    kind: "board-save",
    method: "PUT",
    path: `${BOARDS_PATH}/${id}`,
    body,
    after: queued.has(id) ? [id] : [],
    tab_only: true,
    shows: { board: id, title },
  };
}

// boardDeleteItem deletes a board; a save or title still in the queue for
// it is dropped before it (coregateway#104).
export function boardDeleteItem({
  account,
  id,
  title,
  now,
  seq,
}: {
  account: string;
  id: string;
  title: string;
  now: Date;
  seq: number;
}): OutboxItem {
  return {
    ...base(account, `${id}:delete`, now, seq),
    kind: "board-delete",
    method: "DELETE",
    path: `${BOARDS_PATH}/${id}`,
    body: {},
    shows: { board: id, title },
    after: [],
  };
}

// boardCopy is a refused save's drawing as an Excalidraw file, so a board
// deleted on another device can still be kept.
export function boardCopy(item: OutboxItem): { name: string; blob: Blob } {
  const body = item.body as BoardSaveBody;
  const scene = (body.snapshot ?? {}) as { elements?: unknown[]; appState?: unknown };
  const title = (item.shows as { title?: string } | undefined)?.title || "board";
  const file = {
    type: "excalidraw",
    version: 2,
    source: typeof location === "undefined" ? "" : location.origin,
    elements: scene.elements ?? [],
    appState: scene.appState ?? {},
    files: {},
  };
  return {
    name: `${title.replace(/[\\/:*?"<>|]+/g, "-")}.excalidraw`,
    blob: new Blob([JSON.stringify(file)], { type: "application/json" }),
  };
}

// boardOf names the board an item writes to.
export const boardOf = (item: OutboxItem) => (item.kind === "board" ? item.id : item.path.split("/").pop()!);

// newBoard is a board just created here, as it opens before coredraw has
// it: empty, at revision 0 (its first save merges with whatever coredraw
// then holds).
export function newBoard(id: string, title: string, now: Date): Board {
  const at = now.toISOString();
  return {
    id,
    title,
    revision: 0,
    created_at: at,
    updated_at: at,
    snapshot: {},
    snapshot_version: SNAPSHOT_VERSION,
    doc: "",
  };
}

// withQueuedBoards lists coredraw's boards with the ones created here
// still in the queue, and each queued title in place of the old one.
export function withQueuedBoards(boards: BoardSummary[], items: OutboxItem[]): BoardSummary[] {
  const titles = new Map<string, string>();
  for (const i of items) if (i.kind === "board-title") titles.set(boardOf(i), (i.body as { title: string }).title);
  const have = new Set(boards.map((b) => b.id));
  const created = items
    .filter((i) => i.kind === "board" && !have.has(i.id))
    .map((i) => {
      const b = newBoard(i.id, (i.body as { title: string }).title, new Date(i.made_at));
      return { id: b.id, title: b.title, revision: b.revision, created_at: b.created_at, updated_at: b.updated_at };
    });
  return [...created.reverse(), ...boards].map((b) => (titles.has(b.id) ? { ...b, title: titles.get(b.id)! } : b));
}

// A board's open editors, in this tab and others, hear when a save of it
// is confirmed: its new revision, the doc coredraw kept and when it was
// edited, and the scene coredraw now holds (a merge, or another tab's
// drawing), which an editor takes in before it saves on that revision.
export interface BoardSaved {
  id: string;
  revision: number;
  doc?: string;
  doc_edited_at?: string;
  scene: { snapshot: unknown; snapshot_version: number };
}
const saves = new EventTarget();
const tabs = typeof BroadcastChannel === "undefined" ? undefined : new BroadcastChannel("core-board-saves");
tabs?.addEventListener("message", (e: MessageEvent<BoardSaved>) =>
  saves.dispatchEvent(new CustomEvent<BoardSaved>("saved", { detail: e.data })),
);

export function announceBoardSaved(saved: BoardSaved) {
  saves.dispatchEvent(new CustomEvent<BoardSaved>("saved", { detail: saved }));
  tabs?.postMessage(saved);
}

// onBoardSaved listens for confirmed saves; it returns how to stop.
export function onBoardSaved(listen: (saved: BoardSaved) => void): () => void {
  const handle = (e: Event) => listen((e as CustomEvent<BoardSaved>).detail);
  saves.addEventListener("saved", handle);
  return () => saves.removeEventListener("saved", handle);
}
