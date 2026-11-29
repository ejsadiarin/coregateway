// Engine-agnostic board sync: load, debounced autosave through the Outbox
// queue (ADR-0009), and taking in merges, moved out of the canvas-coupled
// page so the drawing engine can be swapped underneath without touching
// any of this.
//
// The controller never sees a drawing type. It moves an opaque snapshot in and
// out through `SyncEngine`: `capture` reads the current document from whatever
// engine is mounted, `apply` hands a loaded document back to it, and `merge`
// takes in a scene coredraw now holds after merging this device's save with
// another's (coredraw ADR-0001).

import { useCallback, useEffect, useRef, useState } from "react";
import { useIsRestoring, useQueryClient } from "@tanstack/react-query";
import { fetchBoard, saveBoard, snapshotVersion } from "@/lib/draw";
import type { Board } from "@/types/draw";
import { boardKey, boardSaveItem, boardSaves, type BoardSaved } from "@/lib/outbox-boards";
import { useOutbox } from "@/contexts/outbox-context";
import { useAuth } from "@/contexts/auth-context";
import { useOnline } from "@/hooks/use-online";
import { nextSeq } from "@/lib/outbox-notes";
import { outboxKey } from "@/lib/outbox";
import type { BoardSaveBody } from "@/pages/dashboard/draw/scene-merge";

export { boardKey };

export type Phase = "loading" | "ready" | "error";
// saved: nothing waits to send. saving: a save is on its way. waiting: a
// save waits for a connection (or a service that will answer later).
// failed: coredraw refused the save (the board was deleted elsewhere).
export type SaveState = "saved" | "saving" | "waiting" | "failed";

export type BoardMeta = Pick<Board, "id" | "title" | "doc" | "revision">;

// Debounce between the last user edit and the snapshot save. Tight enough that
// a closed tab loses at most this much work; loose enough that dragging a
// shape doesn't spam the queue.
export const AUTOSAVE_DELAY_MS = 1500;

// The engine-facing half of the bridge. Implemented by the page (or the canvas
// adapter) so the controller stays ignorant of the drawing engine.
export interface SyncEngine {
  // The opaque snapshot to persist, or null when the engine has nothing worth
  // saving yet (e.g. not mounted). null is treated as "skip this save".
  capture(): unknown | null;
  // Replace the engine's document with a loaded snapshot. `version` is the
  // board row's `snapshot_version`, which the engine uses to accept or discard
  // the blob.
  apply(snapshot: unknown, version: number): void;
  // Take in a merged scene element by element, keeping what was drawn here
  // since the save that was merged.
  merge(snapshot: unknown, version: number): void;
}

export interface BoardSync {
  phase: Phase;
  loadError: string;
  meta: BoardMeta | null;
  saveState: SaveState;
  // Why a save was refused, when saveState is failed.
  failure: string;
  // Mark the document dirty and arm the debounced save.
  scheduleSave(): void;
  // Fold a doc edit into the board meta and arm the same debounced save.
  updateDoc(doc: string): void;
  reloadLatest(): void;
}

export function useBoardSync(boardId: string | undefined, engine: SyncEngine): BoardSync {
  const queryClient = useQueryClient();
  // The board's last-seen copy is only there once the device's data is
  // restored, so loading waits for that.
  const restoring = useIsRestoring();
  const outbox = useOutbox();
  // The account's id, not the user object: that is read again on every
  // reconnect, and the board must not reload with it.
  const account = useAuth().user?.id;
  const online = useOnline();
  const [phase, setPhase] = useState<Phase>("loading");
  const [loadError, setLoadError] = useState("");
  const [meta, setMeta] = useState<BoardMeta | null>(null);
  // A save made straight to coredraw (no queue: a demo guest) in flight,
  // or why it failed.
  const [direct, setDirect] = useState<"saving" | "failed" | null>(null);
  const [stored, setStored] = useState("");

  const loadedRef = useRef<{ snapshot: unknown; version: number } | null>(null);
  const metaRef = useRef<BoardMeta | null>(null);
  const engineRef = useRef(engine);
  const outboxRef = useRef(outbox);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const alive = useRef(true);
  // When the doc was last edited here (or, until then, on whichever device
  // edited it last): coredraw keeps the later doc (coredraw ADR-0001).
  const docEditedAt = useRef("");
  // An edit waiting out the autosave debounce, cached so unmount can flush it
  // without touching the engine (already disposed by then — children clean up
  // before parent effects).
  const pendingRef = useRef<unknown | null>(null);

  metaRef.current = meta;
  engineRef.current = engine;
  outboxRef.current = outbox;

  const applyCurrent = useCallback(() => {
    const loaded = loadedRef.current;
    if (loaded) engineRef.current.apply(loaded.snapshot, loaded.version);
  }, []);

  const load = useCallback(
    async (id: string) => {
      setPhase("loading");
      setLoadError("");
      if (saveTimer.current) clearTimeout(saveTimer.current);
      const box = outboxRef.current;
      try {
        // Read from the device, not this tab's copy of the queue, which may
        // not have loaded yet.
        const [create, waiting] = account
          ? await Promise.all([box.peek(outboxKey(account, id)), box.peek(outboxKey(account, `${id}:save`))])
          : [undefined, undefined];
        let board: Board;
        try {
          board = await fetchBoard(id);
          queryClient.setQueryData(boardKey(id), board);
        } catch (err) {
          // Out of reach (offline), or made here and not yet in coredraw:
          // the copy last seen here, if any.
          const saved = queryClient.getQueryData<Board>(boardKey(id));
          if (!saved || !(err instanceof TypeError || create)) throw err;
          board = saved;
        }
        if (!alive.current) return;
        // A save still in the queue is newer than any copy: open on it. It
        // merges with coredraw's when it sends, and the editor takes that in.
        const body = waiting?.body as BoardSaveBody | undefined;
        loadedRef.current = body
          ? { snapshot: body.snapshot, version: body.snapshot_version }
          : { snapshot: board.snapshot, version: board.snapshot_version };
        docEditedAt.current = body?.edited_at ?? board.doc_edited_at ?? "";
        setMeta({ id: board.id, title: board.title, doc: body?.doc ?? board.doc, revision: board.revision });
        setDirect(null);
        pendingRef.current = null;
        setPhase("ready");
        applyCurrent();
      } catch (err) {
        if (!alive.current) return;
        setLoadError(err instanceof Error ? err.message : "Couldn't open this board");
        setPhase("error");
      }
    },
    [applyCurrent, queryClient, account],
  );

  // queueSave puts a snapshot of the board in the Outbox queue, replacing
  // any save of it still waiting: each holds the whole board.
  const queueSave = useCallback(
    async (snapshot: unknown, current: BoardMeta) => {
      const body: BoardSaveBody = {
        snapshot,
        snapshot_version: snapshotVersion,
        doc: current.doc,
        revision: current.revision,
        edited_at: docEditedAt.current || new Date().toISOString(),
      };
      // What the board opens on next, here, even before it sends.
      queryClient.setQueryData<Board>(boardKey(current.id), (b) => b && { ...b, snapshot, doc: current.doc });
      const box = outboxRef.current;
      if (!box.enabled || !account) {
        // No queue (a demo guest): straight to coredraw, as before it.
        setDirect("saving");
        try {
          const updated = await saveBoard(current.id, { snapshot, snapshotVersion, doc: current.doc, revision: current.revision });
          if (alive.current) setMeta((m) => m && { ...m, revision: updated.revision });
          setDirect(null);
        } catch {
          setDirect("failed");
        }
        return;
      }
      const item = boardSaveItem({
        account,
        id: current.id,
        body,
        now: new Date(),
        seq: nextSeq(),
        queued: new Set(box.items.map((i) => i.id)),
        title: current.title,
      });
      await box.enqueue(item).catch(() => {
        if (alive.current) setStored("Couldn't keep this drawing on the device: storage is full or blocked.");
      });
    },
    [queryClient, account],
  );

  useEffect(() => {
    alive.current = true;
    if (restoring) return;
    if (boardId) {
      void load(boardId);
    } else {
      setLoadError("No board selected yet — board picking lands with board management.");
      setPhase("error");
    }
    return () => {
      // Switching boards (or leaving the route) unmounts us: queue a
      // still-debounced edit instead of dropping it.
      alive.current = false;
      if (saveTimer.current) clearTimeout(saveTimer.current);
      const current = metaRef.current;
      const pending = pendingRef.current;
      if (current && pending !== null) void queueSave(pending, current);
      pendingRef.current = null;
    };
  }, [boardId, load, restoring, queueSave]);

  // A save of this board confirmed: its new revision, and the merged
  // scene when it was merged with another device's.
  useEffect(() => {
    const onSaved = (e: Event) => {
      const saved = (e as CustomEvent<BoardSaved>).detail;
      if (saved.id !== boardId) return;
      setMeta((m) => m && { ...m, revision: saved.revision });
      if (saved.merged) engineRef.current.merge(saved.merged.snapshot, saved.merged.snapshot_version);
    };
    boardSaves.addEventListener("saved", onSaved);
    return () => boardSaves.removeEventListener("saved", onSaved);
  }, [boardId]);

  const doSave = useCallback(async () => {
    const current = metaRef.current;
    if (!current) return;
    const snapshot = engineRef.current.capture();
    if (snapshot === null) return;
    pendingRef.current = null;
    setStored("");
    await queueSave(snapshot, current);
  }, [queueSave]);

  const scheduleSave = useCallback(() => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    const snapshot = engineRef.current.capture();
    if (snapshot !== null) pendingRef.current = snapshot;
    saveTimer.current = setTimeout(() => void doSave(), AUTOSAVE_DELAY_MS);
  }, [doSave]);

  // Doc edits ride the same debounced save as canvas edits: the doc string
  // lives in the board meta, and doSave reads it from metaRef at fire time
  // (after this render commits), so no save-path changes are needed.
  const updateDoc = useCallback(
    (doc: string) => {
      docEditedAt.current = new Date().toISOString();
      setMeta((m) => (m ? { ...m, doc } : m));
      scheduleSave();
    },
    [scheduleSave],
  );

  const reloadLatest = useCallback(() => {
    if (boardId) void load(boardId);
  }, [boardId, load]);

  // How the board's save stands, from the queue.
  const saveKey = account && boardId ? outboxKey(account, `${boardId}:save`) : "";
  const waiting = outbox.items.find((i) => i.key === saveKey);
  const saveState: SaveState =
    stored || direct === "failed" || waiting?.state === "refused"
      ? "failed"
      : waiting
        ? !online || waiting.attempts > 0
          ? "waiting"
          : "saving"
        : direct === "saving"
          ? "saving"
          : "saved";

  return {
    phase,
    loadError,
    meta,
    saveState,
    failure: stored || waiting?.reason || (direct === "failed" ? "Couldn't save this board." : ""),
    scheduleSave,
    updateDoc,
    reloadLatest,
  };
}
