import { describe, expect, it } from "vitest";
import { partsOf } from "@/lib/outbox";
import {
  changedFields,
  noteArchivedItem,
  noteDeletedItem,
  noteFrontItem,
  notePageItem,
  notePinnedItem,
  noteSnapshotItem,
  noteTextItem,
  recordDeletedItem,
  recordEditItem,
  queueNewTags,
  withQueuedTags,
  tagItem,
  recordTagItem,
  repointTagWrites,
} from "@/lib/outbox-edits";
import { withQueuedEdits } from "@/lib/outbox-notes";
import { recordItems } from "@/lib/outbox-records";
import type { Expense } from "@/types/api";
import type { Note } from "@/types/feed";

const now = new Date("2026-11-29T01:00:00.000Z");
const at = "2026-11-29T01:00:00.000Z";
const note: Note = {
  id: "n1",
  text: "old",
  link: null,
  archived_at: null,
  posted_at: "2026-11-28T04:00:00.000Z",
  origin: "feed",
  created_at: "2026-11-28T04:00:00.000Z",
  updated_at: "2026-11-28T04:00:00.000Z",
};
const expense = { id: "e1", description: "Lunch", amount: 250, currency: "PHP" } as Expense;

describe("note writes", () => {
  it("an edit sends only its text and edit time, and waits for the note's create", () => {
    const item = noteTextItem({ account: "u1", note, text: "new", now, seq: 3 });
    expect(item).toMatchObject({
      id: expect.stringMatching(/^n1:text:3:[0-9a-f-]{36}$/),
      key: expect.stringMatching(/^u1:n1:text:3:[0-9a-f-]{36}$/),
      kind: "note-edit",
      method: "PATCH",
      path: "/api/coreban/notes/n1",
      body: { text: "new", base: "old", edited_at: at },
      after: ["n1"],
      state: "waiting",
    });
    expect(item.shows).toMatchObject({ note: { id: "n1", text: "new" } });
  });

  it("an edit of a page's properties sends them alone, never its text", () => {
    const paged = { ...note, front: "", page_made_at: at };
    const front = "date: 2026-01-05T7:30";
    const item = noteFrontItem({ account: "u1", note: paged, front, postedAt: "2026-01-04T23:30:00.000Z", now, seq: 1 });
    expect(item).toMatchObject({ kind: "note-edit", method: "PATCH", path: "/api/coreban/notes/n1", after: ["n1"] });
    expect(item.body).toEqual({ front, edited_at: at });
    // It shows on the note with its new date, and text queued beside it stays.
    const typed = noteTextItem({ account: "u1", note: paged, text: "new", now, seq: 0 });
    for (const queue of [[typed, item], [item, typed]])
      expect(withQueuedEdits(paged, queue)).toMatchObject({ text: "new", front, posted_at: "2026-01-04T23:30:00.000Z" });
  });

  it("archive and restore send only archived and edit time", () => {
    for (const archived of [true, false]) {
      const item = noteArchivedItem({ account: "u1", note, archived, now, seq: 1 });
      expect(item).toMatchObject({
        kind: "note-archive",
        method: "PATCH",
        body: { archived, edited_at: at },
        after: ["n1"],
      });
      expect(item.shows).toMatchObject({ note: { archived_at: archived ? at : null } });
    }
  });

  it("making a page or a plain note is a PATCH of page with its edit time, after the note's create", () => {
    for (const page of [true, false]) {
      const item = notePageItem({ account: "u1", note, page, now, seq: 1 });
      expect(item).toMatchObject({
        kind: "note-page",
        method: "PATCH",
        path: "/api/coreban/notes/n1",
        body: { page, edited_at: at },
        after: ["n1"],
      });
      expect(item.shows).toMatchObject({ note: { page_made_at: page ? at : null } });
    }
    // A note already a page keeps when it became one.
    const paged = { ...note, page_made_at: "2026-11-01T00:00:00.000Z" };
    expect(notePageItem({ account: "u1", note: paged, page: true, now, seq: 2 }).shows).toMatchObject({
      note: { page_made_at: "2026-11-01T00:00:00.000Z" },
    });
  });

  it("a page made with its text sets both in one edit, showing all of it", () => {
    const item = notePageItem({ account: "u1", note, page: true, text: "Long\n\nall of it", now, seq: 1 });
    expect(item.body).toEqual({ page: true, text: "Long\n\nall of it", base: "old", edited_at: at });
    expect(item.shows).toMatchObject({ note: { text: "Long\n\nall of it", page_made_at: at } });
  });

  it("a pin or unpin is a PATCH of pinned with its edit time, after the note's create", () => {
    for (const pinned of [true, false]) {
      const item = notePinnedItem({ account: "u1", note, pinned, now, seq: 1 });
      expect(item).toMatchObject({
        kind: "note-pin",
        method: "PATCH",
        path: "/api/coreban/notes/n1",
        body: { pinned, edited_at: at },
        after: ["n1"],
      });
      expect(item.shows).toMatchObject({ note: { pinned_at: pinned ? at : null } });
    }
  });

  it("a delete is a DELETE that waits for the note's create", () => {
    const item = noteDeletedItem({ account: "u1", note, now, seq: 1 });
    expect(item).toMatchObject({
      kind: "note-delete",
      method: "DELETE",
      path: "/api/coreban/notes/n1",
      body: {},
      after: ["n1"],
    });
    expect(item.shows).toMatchObject({ note: { id: "n1", text: "old" } });
  });

  it("a record's delete goes before the note's snapshot and archive", () => {
    const del = recordDeletedItem({ account: "u1", kind: "expense", record: expense, now, seq: 1 });
    expect(del).toMatchObject({ kind: "record-delete", method: "DELETE", after: ["e1"] });
    const snapshot = noteSnapshotItem({
      account: "u1",
      note,
      snapshot: expense,
      now,
      seq: 2,
      after: [del.id, note.id],
    });
    const archive = noteArchivedItem({ account: "u1", note, archived: true, now, seq: 3, after: [del.id, note.id] });
    expect(snapshot.after).toEqual([del.id, note.id]);
    expect(archive.after).toEqual([del.id, note.id]);
    // Discarding the record's delete leaves no note snapshot behind.
    expect(partsOf([del, snapshot, archive], del)).toEqual([snapshot, archive]);
  });
});

describe("record writes", () => {
  it("an edit carries the record and only the changes it was given", () => {
    const updated = { ...expense, description: "Lunch with drinks" };
    const item = recordEditItem({
      account: "u1",
      kind: "expense",
      changes: { description: "Lunch with drinks" },
      record: updated,
      now,
      seq: 2,
    });
    expect(item).toMatchObject({
      kind: "record-edit",
      method: "PUT",
      path: "/api/budget/expenses/e1",
      body: { description: "Lunch with drinks", edited_at: at },
      after: ["e1"],
    });
    expect(item.shows).toMatchObject({ kind: "expense", record: updated });
  });
});

describe("tags", () => {
  it("a tag create keeps the tag's id, so record links can wait for it", () => {
    const tag = tagItem({ account: "u1", id: "t1", name: "Urgent", color: "#f00", now, seq: 1 });
    expect(tag).toMatchObject({
      id: "t1",
      key: "u1:t1",
      kind: "tag",
      method: "POST",
      path: "/api/budget/tags",
      body: { id: "t1", name: "Urgent", color: "#f00" },
      after: [],
    });
    const parts = recordItems({
      account: "u1",
      kind: "expense",
      id: "e1",
      request: { description: "Lunch", amount: 1, currency: "PHP", expense_date: "2026-11-29" },
      now,
      seq: () => 0,
      tagIds: ["t1"],
      today: "2026-11-29",
    });
    expect(parts.find((p) => p.kind === "record-tag")?.after).toEqual(["e1", "t1"]);
    expect(partsOf([tag, ...parts], tag).map((p) => p.kind)).toEqual(["record-tag"]);
  });
});

describe("changedFields", () => {
  const prev = {
    id: "e1",
    description: "Lunch",
    amount: 250,
    currency: "PHP",
    category_id: "c1",
    notes: "table 4",
    priority: "need",
    status: "posted",
    expense_date: "2026-11-29",
    time: "09:00",
    recurring_type: "one-time",
    is_debt: false,
    edited_at: "2026-11-28T04:00:00.000Z",
  };

  it("lists only what changed", () => {
    expect(changedFields({ ...prev, amount: "300" }, prev)).toEqual({ amount: "300" });
  });

  it("clears a field the write leaves out instead of letting it stay", () => {
    const next: Record<string, unknown> = { ...prev, notes: undefined, time: undefined, category_id: undefined };
    expect(changedFields(next, prev)).toEqual({ notes: null, time: null, category_id: null });
  });

  it("ignores the fields every write carries", () => {
    expect(changedFields({ ...prev, id: "other", edited_at: "2026-11-29T01:00:00.000Z" }, prev)).toEqual({});
  });
});

describe("write ids", () => {
  it("never repeat for one record across page loads, where seq starts again", () => {
    const at = new Date("2026-11-29T00:00:00Z");
    const a = noteTextItem({ account: "u1", note: { id: "n1", text: "a" } as never, text: "a", now: at, seq: 0 });
    const b = noteTextItem({ account: "u1", note: { id: "n1", text: "b" } as never, text: "b", now: at, seq: 0 });
    expect(a.key).not.toBe(b.key);
  });
});

describe("queueNewTags", () => {
  const ids = ["t-new-1", "t-new-2"];
  const opts = (waitFor?: string) => {
    let n = 0;
    let i = 0;
    return { account: "u1", now: new Date("2026-11-29T00:00:00Z"), seq: () => n++, newId: () => ids[i++], waitFor };
  };

  it("keeps existing tags and queues a create for each new name", () => {
    const got = queueNewTags([{ id: "t1", name: "Food" }, { name: "Gym" }], opts());
    expect(got.ids).toEqual(["t1", "t-new-1"]);
    expect([...got.fresh]).toEqual(["t-new-1"]);
    expect(got.items).toHaveLength(1);
    expect(got.items[0]).toMatchObject({ kind: "tag", id: "t-new-1", body: { id: "t-new-1", name: "Gym" }, after: [] });
  });

  it("makes a new tag wait for the record its save makes", () => {
    const got = queueNewTags([{ name: "Gym" }], opts("e1"));
    expect(got.items[0].after).toEqual(["e1"]);
  });
});

describe("withQueuedTags", () => {
  const queued = tagItem({ account: "u1", id: "t9", name: "Travel", now: new Date(), seq: 0 });

  it("adds tags still waiting to be created", () => {
    expect(withQueuedTags([{ id: "t1", name: "Food" }], [queued])?.map((t) => t.name)).toEqual(["Food", "Travel"]);
  });

  it("shows them before the list has loaded, offline", () => {
    expect(withQueuedTags(undefined, [queued])?.map((t) => t.id)).toEqual(["t9"]);
  });

  it("lists a tag once corefinance has it, and leaves out refused ones", () => {
    expect(withQueuedTags([{ id: "t9", name: "Travel" }], [queued])).toHaveLength(1);
    expect(withQueuedTags([], [{ ...queued, state: "refused" }])).toEqual([]);
  });
});

describe("repointTagWrites", () => {
  // Another device made #inom first: corefinance answers its tag, and the
  // links waiting on this device's create move onto it.
  it("moves the links waiting on a tag create onto the tag corefinance answered", () => {
    const create = tagItem({ account: "u1", id: "mine", name: "inom", now, seq: 1 });
    expect(create.tab_only).toBe(true);
    const add = recordTagItem({ account: "u1", kind: "expense", recordId: "e1", tagId: "mine", add: true, now, seq: 2, waits: ["mine"] });
    const remove = recordTagItem({ account: "u1", kind: "income", recordId: "i1", tagId: "mine", add: false, now, seq: 3 });
    const other = recordTagItem({ account: "u1", kind: "expense", recordId: "e2", tagId: "trip", add: true, now, seq: 4 });

    const moved = repointTagWrites([create, add, remove, other], "mine", "theirs");
    expect(moved.map((i) => i.key)).toEqual([add.key, remove.key]);
    expect(moved[0].body).toEqual({ tag_id: "theirs" });
    expect(moved[0].after).toEqual(["e1"]);
    expect(moved[1].path).toBe("/api/budget/incomes/i1/tags/theirs");
  });
});
