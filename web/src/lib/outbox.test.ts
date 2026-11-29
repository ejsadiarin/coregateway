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

  it("says a record gone is deleted on another device (ADR-0009)", () => {
    expect(refusalReason(404, { error: "board not found" })).toBe("It was deleted on another device.");
  });
});

describe("forAccount", () => {
  it("keeps one account's items from another", () => {
    const mine = item("a");
    const theirs = item("b", { account: "u2", key: outboxKey("u2", "b") });
    expect(forAccount([mine, theirs], "u1")).toEqual([mine]);
  });
});
