import { describe, expect, it } from "vitest";
import {
  type OutboxItem,
  backoffMs,
  outcomeOf,
  sendable,
  refusalReason,
  withFailure,
  forAccount,
  outboxKey,
  undoOfCreate,
  unreachable,
} from "@/lib/outbox";

const item = (id: string, over: Partial<OutboxItem> = {}): OutboxItem => ({
  key: outboxKey("u1", id),
  id,
  account: "u1",
  kind: "note",
  method: "POST",
  path: "/api/coreban/notes",
  body: { id, text: id },
  after: [],
  made_at: "2026-11-29T09:00:00.000Z",
  seq: 0,
  state: "waiting",
  attempts: 0,
  ...over,
});

describe("outcomeOf", () => {
  it("sorts each answer into what the queue does next", () => {
    expect(outcomeOf(200)).toBe("sent");
    expect(outcomeOf(201)).toBe("sent");
    expect(outcomeOf(400)).toBe("refused");
    expect(outcomeOf(409)).toBe("refused");
    expect(outcomeOf(413)).toBe("refused");
    expect(outcomeOf(401)).toBe("signed-out");
    expect(outcomeOf(500)).toBe("retry");
    expect(outcomeOf(502)).toBe("retry");
    expect(outcomeOf(503)).toBe("retry");
    expect(outcomeOf(429)).toBe("retry");
    // A network error has no status.
    expect(outcomeOf(undefined)).toBe("retry");
  });

  it("refuses for good what no resend can fix", () => {
    expect(outcomeOf(403)).toBe("refused");
    expect(outcomeOf(404)).toBe("refused");
    expect(outcomeOf(422)).toBe("refused");
  });
});

describe("sendable", () => {
  it("sends in the order things were made", () => {
    const items = [
      item("b", { made_at: "2026-11-29T09:01:00.000Z" }),
      item("a", { made_at: "2026-11-29T09:00:00.000Z" }),
      item("c", { made_at: "2026-11-29T09:01:00.000Z", seq: 1 }),
    ];
    expect(sendable(items, 0).map((i) => i.id)).toEqual(["a", "b", "c"]);
  });

  it("holds a reply until the note it answers has gone", () => {
    const items = [item("note"), item("reply", { after: ["note"], seq: 1 })];
    expect(sendable(items, 0).map((i) => i.id)).toEqual(["note"]);
    expect(sendable([items[1]], 0).map((i) => i.id)).toEqual(["reply"]);
  });

  it("keeps sending what doesn't depend on a refused item", () => {
    const items = [
      item("bad", { state: "refused", reason: "too long" }),
      item("reply", { after: ["bad"], seq: 1 }),
      item("other", { seq: 2 }),
    ];
    expect(sendable(items, 0).map((i) => i.id)).toEqual(["other"]);
  });

  it("holds a board's later kanban writes behind one waiting out a retry", () => {
    const k = (id: string, seq: number, board: string, over: Partial<OutboxItem> = {}) =>
      item(id, { kind: "kanban-card-move" as OutboxItem["kind"], seq, shows: { board_id: board }, ...over });
    const items = [
      k("move", 0, "b1", { retry_at: 5000, attempts: 1 }),
      k("delete-column", 1, "b1"),
      k("other-board", 2, "b2"),
    ];
    expect(sendable(items, 0).map((i) => i.id)).toEqual(["other-board"]);
    expect(sendable(items, 5000).map((i) => i.id)).toEqual(["move", "other-board"]);
  });

  it("lets a board's writes pass one stuck behind a refused item", () => {
    const k = (id: string, seq: number, over: Partial<OutboxItem> = {}) =>
      item(id, { kind: "kanban-card" as OutboxItem["kind"], seq, shows: { board_id: "b1" }, ...over });
    const items = [item("note", { state: "refused" }), k("card-from-note", 1, { after: ["note"] }), k("next", 2)];
    expect(sendable(items, 0).map((i) => i.id)).toEqual(["next"]);
  });

  it("lets a board's writes pass a refused one", () => {
    const k = (id: string, seq: number, over: Partial<OutboxItem> = {}) =>
      item(id, { kind: "kanban-card-edit" as OutboxItem["kind"], seq, shows: { board_id: "b1" }, ...over });
    expect(sendable([k("bad", 0, { state: "refused" }), k("next", 1)], 0).map((i) => i.id)).toEqual(["next"]);
  });

  it("waits out an item's backoff", () => {
    const items = [item("a", { retry_at: 5000 })];
    expect(sendable(items, 4999)).toEqual([]);
    expect(sendable(items, 5000).map((i) => i.id)).toEqual(["a"]);
  });
});

describe("withFailure", () => {
  it("marks a refusal with the service's reason, and stops retrying it", () => {
    const next = withFailure(item("a"), "refused", 1000, "a note holds at most 4000 characters");
    expect(next).toMatchObject({ state: "refused", reason: "a note holds at most 4000 characters" });
    expect(next.retry_at).toBeUndefined();
  });

  it("backs a retry off further each time", () => {
    const once = withFailure(item("a"), "retry", 1000);
    const twice = withFailure(once, "retry", 1000);
    expect(once.state).toBe("waiting");
    expect(once.attempts).toBe(1);
    expect(twice.attempts).toBe(2);
    expect(twice.retry_at! - 1000).toBeGreaterThan(once.retry_at! - 1000);
  });
});

describe("backoffMs", () => {
  it("doubles from a second up to five minutes", () => {
    expect(backoffMs(0, () => 0.5)).toBe(1000);
    expect(backoffMs(1, () => 0.5)).toBe(2000);
    expect(backoffMs(20, () => 0.5)).toBe(300_000);
  });

  it("spreads retries so tabs and devices don't line up", () => {
    expect(backoffMs(3, () => 0)).toBeLessThan(backoffMs(3, () => 1));
  });
});

describe("refusalReason", () => {
  it("reads the service's own explanation", () => {
    expect(refusalReason(400, { error: "a note holds at most 4000 characters" })).toBe(
      "a note holds at most 4000 characters",
    );
  });

  it("says something useful without one", () => {
    expect(refusalReason(413, null)).toMatch(/too large/i);
    expect(refusalReason(409, "nope")).toMatch(/refused/i);
  });

  it("says a record gone without a reason is deleted on another device (ADR-0009)", () => {
    expect(refusalReason(404, null)).toBe("It was deleted on another device.");
  });
});

describe("forAccount", () => {
  it("keeps one account's items from another", () => {
    const mine = item("a");
    const theirs = item("b", { account: "u2", key: outboxKey("u2", "b") });
    expect(forAccount([mine, theirs], "u1")).toEqual([mine]);
  });
});

describe("undoOfCreate", () => {
  const now = new Date("2026-11-29T00:00:00Z");

  it("deletes a create that landed after it was discarded", () => {
    const board = item("b1", { kind: "kanban-board" as OutboxItem["kind"], path: "/api/coreban/boards", body: { id: "b1", name: "x" } });
    expect(undoOfCreate(board, now, "u")).toMatchObject({
      kind: "undo-create",
      method: "DELETE",
      path: "/api/coreban/boards/b1",
      state: "waiting",
      after: [],
    });
  });

  it("has nothing to undo for an edit or a write without an id", () => {
    expect(undoOfCreate(item("e", { method: "PATCH", body: { id: "x" } }), now, "u")).toBeUndefined();
    expect(undoOfCreate(item("t", { body: { tag_id: "t1" } }), now, "u")).toBeUndefined();
  });
});

describe("unreachable", () => {
  it("is set by a write waiting out a retry after a network error", () => {
    expect(unreachable([item("a")])).toBe(false);
    expect(unreachable([item("a", { attempts: 1 })])).toBe(true);
  });

  it("is not set by a service that answered, or a refusal", () => {
    expect(unreachable([item("a", { attempts: 1, status: 502 })])).toBe(false);
    expect(unreachable([item("a", { attempts: 1, state: "refused", status: 400 })])).toBe(false);
  });
});
