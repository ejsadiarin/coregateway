import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import { SNAPSHOT_VERSION } from "@/lib/snapshot-version";
import { outcomeOf } from "@/lib/outbox";

// Merging a board saved on two devices (coredraw ADR-0001, coregateway
// ADR-0009). coredraw guards each save with the board's revision; a save
// made against an old one is refused (409). The web then reads the board,
// merges the two scenes element by element with Excalidraw's own
// reconcile (each element's version, then versionNonce), and saves the
// merge against the revision it read. Deleted elements stay in a scene as
// tombstones (isDeleted), so a deletion survives the merge.

// Reconcile is Excalidraw's reconcileElements, passed in so this stays
// free of the editor (which needs a browser to load).
export type Reconcile = (
  local: readonly ExcalidrawElement[],
  remote: readonly ExcalidrawElement[],
) => ExcalidrawElement[];

interface Scene {
  elements: ExcalidrawElement[];
  appState?: unknown;
}

const asScene = (raw: unknown): Scene | null =>
  raw && typeof raw === "object" && Array.isArray((raw as Scene).elements) ? (raw as Scene) : null;

// mergeSnapshots merges this device's snapshot (local) into the board's
// (remote, saved as remoteVersion). This device's view settings stay. A
// board scene of another snapshot version (or none) can't be read: local
// stands, as a plain save of it would.
export function mergeSnapshots(local: unknown, remote: unknown, remoteVersion: number, reconcile: Reconcile): unknown {
  const mine = asScene(local);
  const theirs = remoteVersion === SNAPSHOT_VERSION ? asScene(remote) : null;
  if (!mine || !theirs) return local;
  return { ...mine, elements: reconcile(mine.elements, theirs.elements) };
}

// BoardSaveBody is a save as coredraw takes it: edited_at is when the doc
// was last edited here, so coredraw keeps whichever device's doc is later.
export interface BoardSaveBody {
  snapshot: unknown;
  snapshot_version: number;
  doc: string;
  revision: number;
  edited_at: string;
}

export interface BoardSaveIO {
  // status undefined is a network error.
  put(body: BoardSaveBody): Promise<{ status?: number; body?: unknown }>;
  get(): Promise<{ status?: number; body?: unknown }>;
  reconcile: Reconcile;
}

// sendBoardSave saves body, merging and saving again while coredraw
// refuses it for an old revision, at most tries times; after that it
// answers as a network error would, to try again later. merged says the
// saved scene is a merge, which an open editor should take in.
export async function sendBoardSave(
  body: BoardSaveBody,
  io: BoardSaveIO,
  tries = 5,
): Promise<{ status?: number; body?: unknown; sent: BoardSaveBody; merged: boolean }> {
  let current = body;
  for (let i = 1; ; i++) {
    const r = await io.put(current);
    const merged = current !== body;
    if (r.status !== 409) return { ...r, sent: current, merged };
    if (i >= tries) return { sent: current, merged };
    const g = await io.get();
    if (outcomeOf(g.status) !== "sent") return { status: g.status, body: g.body, sent: current, merged };
    const board = g.body as { revision: number; snapshot: unknown; snapshot_version: number };
    current = {
      ...current,
      snapshot: mergeSnapshots(current.snapshot, board.snapshot, board.snapshot_version, io.reconcile),
      revision: board.revision,
    };
  }
}
