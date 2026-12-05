import { describe, expect, it } from "vitest";
import type { Note } from "@/types/feed";
import { noteItem, queuedNote, queuedNotes, reworded, withQueued, withQueuedEdits } from "@/lib/outbox-notes";
import { noteArchivedItem, notePageItem, notePinnedItem, noteTextItem } from "@/lib/outbox-edits";
import type { QueuedFile } from "@/lib/outbox-files";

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

describe("with files", () => {
  const file = (id: string, over: Partial<QueuedFile> = {}): QueuedFile => ({
    id,
    name: `${id}.png`,
    kind: "image",
    content_type: "image/webp",
    blob: new Blob([new Uint8Array(7)], { type: "image/webp" }),
    width: 4,
    height: 3,
    ...over,
  });
  const urls = (f: QueuedFile) => ({ url: `blob:${f.id}`, poster_url: f.poster ? `blob:${f.id}.poster` : undefined });

  it("shows a waiting note's files from the device, at once", () => {
    const video = file("v", { kind: "video", content_type: "video/mp4", poster: new Blob(["p"]) });
    const item = noteItem({ account: "u1", id: "n1", text: "", now, seq: 0, queued: new Set(), files: [file("a"), video] });
    expect(queuedNote(item, undefined, urls).attachments).toEqual([
      // A photo was re-encoded to WebP, and downloads as one.
      { id: "a", kind: "image", content_type: "image/webp", size: 7, width: 4, height: 3, filename: "a.webp", url: "blob:a" },
      {
        id: "v",
        kind: "video",
        content_type: "video/mp4",
        size: 7,
        width: 4,
        height: 3,
        filename: "v.png",
        url: "blob:v",
        poster_url: "blob:v.poster",
      },
    ]);
  });

  it("an edited note sends again with only the files kept, refusals cleared", () => {
    const item = noteItem({
      account: "u1",
      id: "n1",
      text: "x",
      now,
      seq: 0,
      queued: new Set(),
      files: [file("a"), file("b", { reason: "over your quota" })],
    });
    const again = reworded({ ...item, state: "refused", reason: "b.png: over your quota" }, "y", [file("a")]);
    expect(again).toMatchObject({ id: "n1", state: "waiting", attempts: 0, body: { text: "y", attachments: ["a"] } });
    expect(again.reason).toBeUndefined();
    expect(again.files?.map((f) => f.id)).toEqual(["a"]);
  });

  it("an edit that drops every file sends plain text", () => {
    const item = noteItem({ account: "u1", id: "n1", text: "x", now, seq: 0, queued: new Set(), files: [file("a")] });
    const again = reworded(item, "y", []);
    expect(again.body).not.toHaveProperty("attachments");
    expect(again.files).toBeUndefined();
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

describe("withQueuedEdits", () => {
  it("shows every queued change to a served note, in queue order", () => {
    const served = note("n1", "2026-11-28T00:00:00.000Z", { page_made_at: "2026-11-01T00:00:00.000Z" });
    const later = new Date("2026-11-29T10:00:00.000Z");
    const edits = [
      noteTextItem({ account: "u1", note: served, text: "first", now, seq: 1 }),
      noteArchivedItem({ account: "u1", note: served, archived: true, now, seq: 2 }),
      noteTextItem({ account: "u1", note: served, text: "second", now: later, seq: 3 }),
      notePageItem({ account: "u1", note: served, page: true, now, seq: 4 }),
      noteTextItem({ account: "u1", note: note("other", now.toISOString()), text: "not this one", now, seq: 5 }),
    ];
    const shown = withQueuedEdits(served, edits);
    expect(shown.text).toBe("second");
    expect(shown.archived_at).toBe(now.toISOString());
    // Already a page, it keeps when it became one.
    expect(shown.page_made_at).toBe("2026-11-01T00:00:00.000Z");
  });
});

describe("queuedNotes", () => {
  it("a queued page with its text shows that text", () => {
    const served = note("n1", "2026-11-28T00:00:00.000Z");
    const edit = notePageItem({ account: "u1", note: served, page: true, text: "all of it", now, seq: 1 });
    expect(withQueuedEdits(served, [edit])).toMatchObject({ text: "all of it", page_made_at: now.toISOString() });
  });

  it("shows a queued pin on the waiting note it pins", () => {
    const post = noteItem({ account: "u1", id: "q1", text: "keep", now, seq: 1, queued: new Set() });
    const waiting = queuedNote(post);
    const pin = notePinnedItem({ account: "u1", note: waiting, pinned: true, now, seq: 2 });
    expect(queuedNotes([post], [], undefined, [pin])[0].pinned_at).toBe(now.toISOString());
  });

  it("shows a queued page on the waiting note, beside a queued edit of its text", () => {
    const post = noteItem({ account: "u1", id: "q1", text: "plan", now, seq: 1, queued: new Set() });
    const waiting = queuedNote(post);
    const page = notePageItem({ account: "u1", note: waiting, page: true, now, seq: 2 });
    const text = noteTextItem({ account: "u1", note: waiting, text: "plan, longer", now, seq: 3 });
    const [shown] = queuedNotes([post], [], undefined, [page, text]);
    expect(shown.page_made_at).toBe(now.toISOString());
    expect(shown.text).toBe("plan, longer");
  });
});
