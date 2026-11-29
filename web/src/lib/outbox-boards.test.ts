import { describe, expect, it } from "vitest";
import { boardCreateItem, boardDeleteItem, boardOf, boardSaveItem, boardTitleItem, withQueuedBoards } from "@/lib/outbox-boards";
import { SNAPSHOT_VERSION } from "@/lib/snapshot-version";

const now = new Date("2026-11-29T01:00:00.000Z");
const at = now.toISOString();
const save = {
  snapshot: { elements: [] },
  snapshot_version: SNAPSHOT_VERSION,
  doc: "",
  revision: 0,
  edited_at: at,
};

describe("board items", () => {
  it("creates a board with the web's id and when it was made", () => {
    expect(boardCreateItem({ account: "u1", id: "b1", title: "Plan", now, seq: 0 })).toMatchObject({
      key: "u1:b1",
      kind: "board",
      method: "POST",
      path: "/api/coredraw/boards",
      body: { id: "b1", title: "Plan", edited_at: at },
      after: [],
    });
  });

  it("deletes a board under its own key, with the title for the queue", () => {
    expect(boardDeleteItem({ account: "u1", id: "b1", title: "Plan", now, seq: 4 })).toMatchObject({
      key: "u1:b1:delete",
      id: "b1:delete",
      kind: "board-delete",
      method: "DELETE",
      path: "/api/coredraw/boards/b1",
      body: {},
      shows: { board: "b1", title: "Plan" },
      after: [],
    });
  });

  it("keeps one title and one save per board, each waiting for a queued create", () => {
    const title = boardTitleItem({ account: "u1", id: "b1", title: "New", now, seq: 1, queued: new Set(["b1"]) });
    expect(title).toMatchObject({
      key: "u1:b1:title",
      kind: "board-title",
      method: "PATCH",
      path: "/api/coredraw/boards/b1",
      body: { title: "New", edited_at: at },
      after: ["b1"],
    });
    const s = boardSaveItem({ account: "u1", id: "b1", body: save, now, seq: 2, queued: new Set(), title: "New" });
    expect(s).toMatchObject({
      key: "u1:b1:save",
      kind: "board-save",
      method: "PUT",
      body: save,
      after: [],
      tab_only: true,
    });
    expect([title, s].map(boardOf)).toEqual(["b1", "b1"]);
  });
});

describe("withQueuedBoards", () => {
  const served = [{ id: "b0", title: "Old", revision: 3, created_at: at, updated_at: at }];

  it("lists boards made here first, until coredraw has them", () => {
    const create = boardCreateItem({ account: "u1", id: "b1", title: "Plan", now, seq: 0 });
    expect(withQueuedBoards(served, [create]).map((b) => [b.id, b.title])).toEqual([
      ["b1", "Plan"],
      ["b0", "Old"],
    ]);
    expect(withQueuedBoards([...served, { ...served[0], id: "b1", title: "Plan" }], [create])).toHaveLength(2);
  });

  it("shows a queued title in place of the old one", () => {
    const title = boardTitleItem({ account: "u1", id: "b0", title: "Renamed", now, seq: 0, queued: new Set() });
    expect(withQueuedBoards(served, [title])[0].title).toBe("Renamed");
  });
});
