import { describe, expect, it } from "vitest";
import type { Note } from "@/types/feed";
import { noteItem, queuedNote, withQueued } from "@/lib/outbox-notes";

const note = (id: string, posted_at: string, over: Partial<Note> = {}): Note => ({
  id,
  text: id,
  link: null,
  archived_at: null,
  posted_at,
  origin: "feed",
  created_at: posted_at,
  updated_at: posted_at,
  ...over,
});

const now = new Date("2026-11-29T09:00:00.000Z");

describe("noteItem", () => {
  it("posts the note with its own id and when it was written", () => {
    const item = noteItem({ account: "u1", id: "n1", text: "hi", now, seq: 3, queued: new Set() });
    expect(item).toMatchObject({
      key: "u1:n1",
      id: "n1",
      kind: "note",
      method: "POST",
      path: "/api/coreban/notes",
      body: { id: "n1", text: "hi", posted_at: "2026-11-29T09:00:00.000Z" },
      after: [],
      made_at: "2026-11-29T09:00:00.000Z",
      seq: 3,
      state: "waiting",
      attempts: 0,
    });
  });

  it("makes a reply to a waiting note wait for it", () => {
    const item = noteItem({ account: "u1", id: "r", text: "re", replyTo: "n1", now, seq: 0, queued: new Set(["n1"]) });
    expect(item.body).toMatchObject({ reply_to: "n1" });
    expect(item.after).toEqual(["n1"]);
  });

  it("lets a reply to a note already in the Feed go at once", () => {
    const item = noteItem({ account: "u1", id: "r", text: "re", replyTo: "n0", now, seq: 0, queued: new Set() });
    expect(item.after).toEqual([]);
  });
});

describe("queuedNote", () => {
  it("shows a waiting note as the note it will be", () => {
    const item = noteItem({ account: "u1", id: "n1", text: "hi", now, seq: 0, queued: new Set() });
    expect(queuedNote(item)).toEqual(note("n1", "2026-11-29T09:00:00.000Z", { text: "hi", reply_to: null }));
  });

  it("quotes the note a reply answers, as it is now", () => {
    const answered = note("n0", "2026-11-28T09:00:00.000Z", { reply_to: { deleted: false, note: null } });
    const item = noteItem({ account: "u1", id: "r", text: "re", replyTo: "n0", now, seq: 0, queued: new Set() });
    expect(queuedNote(item, answered).reply_to).toEqual({ deleted: false, note: { ...answered, reply_to: null } });
  });
});

describe("withQueued", () => {
  const a = note("a", "2026-11-29T08:00:00.000Z");
  const c = note("c", "2026-11-29T10:00:00.000Z");

  it("puts waiting notes in their place among the Feed's", () => {
    const b = note("b", "2026-11-29T09:00:00.000Z");
    expect(withQueued([a, c], [b]).map((n) => n.id)).toEqual(["a", "b", "c"]);
  });

  it("shows the Feed's own copy once the note has arrived", () => {
    const arrived = { ...a, text: "from coreban" };
    expect(withQueued([arrived], [a])).toEqual([arrived]);
  });

  it("keeps the Feed's order for notes posted at the same time", () => {
    const x = note("x", "2026-11-29T08:00:00.000Z");
    expect(withQueued([a, x], []).map((n) => n.id)).toEqual(["a", "x"]);
  });
});
