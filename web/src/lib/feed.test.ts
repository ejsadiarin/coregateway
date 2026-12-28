import { describe, expect, it } from "vitest";
import type { InfiniteData } from "@tanstack/react-query";
import {
  appendNote,
  dayLabel,
  dayNet,
  feedDays,
  archivePrompt,
  canErase,
  deleteRecordPrompt,
  enterSends,
  feedNotes,
  linkSummary,
  noteCopyText,
  notePreview,
  noteTime,
  quoteLine,
  removeNote,
  replaceNote,
  splitLinks,
  withPinnedNote,
} from "./feed";
import type { FeedPage, Note, NoteCard, NoteLink } from "@/types/feed";
import type { KanbanReminder } from "@/types/kanban";
import type { Expense, Income } from "@/types/api";

const note = (id: string, text = id): Note => ({
  id,
  text,
  link: null,
  archived_at: null,
  posted_at: "2026-11-11T10:00:00Z",
  origin: "feed",
  created_at: "2026-11-11T10:00:00Z",
  updated_at: "2026-11-11T10:00:00Z",
});

// pages[0] is the newest page; each later page goes further back in time.
const feed = (...pages: string[][]): InfiniteData<FeedPage, string | undefined> => ({
  pages: pages.map((ids) => ({ notes: ids.map((id) => note(id)), older: null })),
  pageParams: pages.map((_, i) => (i === 0 ? undefined : `c${i}`)),
});

describe("feedNotes", () => {
  it("reads the pages back as one feed, oldest first", () => {
    expect(feedNotes(feed(["d", "e"], ["b", "c"], ["a"])).map((n) => n.id)).toEqual(["a", "b", "c", "d", "e"]);
  });

  it("shows a note only once if a refetch moved it across a page boundary", () => {
    expect(feedNotes(feed(["c", "d"], ["b", "c"])).map((n) => n.id)).toEqual(["b", "c", "d"]);
  });

  it("is empty before the first page loads", () => {
    expect(feedNotes(undefined)).toEqual([]);
  });
});

describe("withPinnedNote", () => {
  const at = (id: string, posted_at: string, pinned_at: string | null = "2026-12-01T00:00:00Z"): Note => ({
    ...note(id),
    posted_at,
    pinned_at,
  });
  // A Pinned view: c, d newest; a, b on the older page, which says so.
  const pinnedView = (): InfiniteData<FeedPage, string | undefined> => ({
    pages: [
      { notes: [at("c", "2026-11-10T00:00:00Z"), at("d", "2026-11-12T00:00:00Z")], older: "c1" },
      { notes: [at("a", "2026-11-01T00:00:00Z"), at("b", "2026-11-03T00:00:00Z")], older: null },
    ],
    pageParams: [undefined, "c1"],
  });
  const ids = (d: Parameters<typeof feedNotes>[0]) => feedNotes(d).map((n) => n.id);

  it("puts a just-pinned note in its place by when it was posted", () => {
    expect(ids(withPinnedNote(pinnedView(), at("x", "2026-11-11T00:00:00Z")))).toEqual(["a", "b", "c", "x", "d"]);
    expect(ids(withPinnedNote(pinnedView(), at("y", "2026-11-02T00:00:00Z")))).toEqual(["a", "y", "b", "c", "d"]);
    expect(ids(withPinnedNote(pinnedView(), at("z", "2026-11-20T00:00:00Z")))).toEqual(["a", "b", "c", "d", "z"]);
  });

  it("leaves a note older than every loaded page for that page to bring", () => {
    const view = pinnedView();
    view.pages[1].older = "c2";
    expect(ids(withPinnedNote(view, at("old", "2026-10-01T00:00:00Z")))).toEqual(["a", "b", "c", "d"]);
  });

  it("changes nothing for an unpinned note or one already there", () => {
    expect(ids(withPinnedNote(pinnedView(), at("x", "2026-11-11T00:00:00Z", null)))).toEqual(["a", "b", "c", "d"]);
    expect(ids(withPinnedNote(pinnedView(), at("c", "2026-11-10T00:00:00Z")))).toEqual(["a", "b", "c", "d"]);
  });
});

describe("cache updates", () => {
  it("appends a posted note to the end of the newest page", () => {
    const next = appendNote(feed(["b"], ["a"]), note("c"));
    expect(feedNotes(next).map((n) => n.id)).toEqual(["a", "b", "c"]);
  });

  it("replaces an edited or archived note in place", () => {
    const edited = { ...note("b", "changed"), archived_at: "2026-11-11T11:00:00Z" };
    const next = replaceNote(feed(["c"], ["a", "b"]), edited);
    expect(feedNotes(next).map((n) => [n.id, n.text, n.archived_at])).toEqual([
      ["a", "a", null],
      ["b", "changed", "2026-11-11T11:00:00Z"],
      ["c", "c", null],
    ]);
  });

  it("removes a permanently deleted note from every page", () => {
    const next = removeNote(feed(["b", "c"], ["a", "b"]), "b");
    expect(feedNotes(next).map((n) => n.id)).toEqual(["a", "c"]);
  });

  it("leaves an unloaded feed alone", () => {
    expect(appendNote(undefined, note("a"))).toBeUndefined();
    expect(replaceNote(undefined, note("a"))).toBeUndefined();
    expect(removeNote(undefined, "a")).toBeUndefined();
  });
});

describe("splitLinks", () => {
  it("leaves plain text as one piece", () => {
    expect(splitLinks("buy milk")).toEqual([{ text: "buy milk" }]);
  });

  it("finds http and https links among text", () => {
    expect(splitLinks("read https://example.com/a?b=1#c then http://x.io")).toEqual([
      { text: "read " },
      { text: "https://example.com/a?b=1#c", href: "https://example.com/a?b=1#c" },
      { text: " then " },
      { text: "http://x.io", href: "http://x.io" },
    ]);
  });

  it("links a bare www address over https", () => {
    expect(splitLinks("www.example.com")).toEqual([{ text: "www.example.com", href: "https://www.example.com" }]);
  });

  it("keeps sentence punctuation and wrapping brackets out of the link", () => {
    expect(splitLinks("see (https://example.com/x). ok?")).toEqual([
      { text: "see (" },
      { text: "https://example.com/x", href: "https://example.com/x" },
      { text: "). ok?" },
    ]);
    expect(splitLinks("https://en.wikipedia.org/wiki/Go_(programming_language),")).toEqual([
      {
        text: "https://en.wikipedia.org/wiki/Go_(programming_language)",
        href: "https://en.wikipedia.org/wiki/Go_(programming_language)",
      },
      { text: "," },
    ]);
  });

  it("never links other schemes", () => {
    expect(splitLinks("javascript:alert(1) ftp://x")).toEqual([{ text: "javascript:alert(1) ftp://x" }]);
  });

  it("keeps line breaks in the text around links", () => {
    expect(splitLinks("a\nhttps://x.io\nb")).toEqual([
      { text: "a\n" },
      { text: "https://x.io", href: "https://x.io" },
      { text: "\nb" },
    ]);
  });
});

describe("noteTime", () => {
  const now = new Date(2026, 10, 11, 18, 0);

  it("shows only the time for a note posted today", () => {
    expect(noteTime(new Date(2026, 10, 11, 9, 5).toISOString(), now)).toBe("9:05 AM");
  });

  it("says Yesterday for yesterday's note", () => {
    expect(noteTime(new Date(2026, 10, 10, 21, 30).toISOString(), now)).toBe("Yesterday, 9:30 PM");
  });

  it("adds the day for an older note", () => {
    expect(noteTime(new Date(2026, 10, 9, 21, 30).toISOString(), now)).toBe("Mon 9 Nov, 9:30 PM");
  });

  it("adds the year for a note from another year", () => {
    expect(noteTime(new Date(2025, 0, 2, 7, 0).toISOString(), now)).toBe("Thu 2 Jan 2025, 7:00 AM");
  });
});

const reminder: KanbanReminder = {
  id: "r1",
  message: "call dentist",
  schedule: { kind: "once", at: "2026-11-17T07:00:00+08:00" },
  next_fire_at: "2026-11-17T07:00:00+08:00",
  paused: null,
  last_delivery: null,
  card: null,
  created_at: "2026-11-11T10:00:00+08:00",
  updated_at: "2026-11-11T10:00:00+08:00",
};

const card: NoteCard = {
  id: "c1",
  board_id: "b1",
  board_name: "Homelab",
  column_name: "Doing",
  status: "in_progress",
  title: "fix NAS backup",
  archived_at: null,
};

const linked = (link: NoteLink, archived = false): Note => ({
  ...note("n"),
  text: "",
  link,
  archived_at: archived ? "2026-11-12T10:00:00Z" : null,
});

describe("linkSummary", () => {
  it("names a reminder and when it fires next, in the owner's own wall time", () => {
    expect(linkSummary({ kind: "reminder", deleted: false, reminder }, 2026)).toEqual({
      title: "call dentist",
      detail: "Tue 17 Nov, 7:00 AM",
    });
  });

  it("says how a recurring reminder repeats once nothing is left to send", () => {
    const daily = { ...reminder, schedule: { kind: "daily" as const, time: "07:00" }, next_fire_at: null };
    expect(linkSummary({ kind: "reminder", deleted: false, reminder: daily }, 2026).detail).toBe("Daily at 7:00 AM");
  });

  it("names a card with its board, column, and status", () => {
    expect(linkSummary({ kind: "card", deleted: false, card }, 2026)).toEqual({
      title: "fix NAS backup",
      detail: "Homelab · Doing · In progress",
    });
    expect(linkSummary({ kind: "card", deleted: false, card: { ...card, archived_at: "2026-11-12T00:00:00Z" } }, 2026).detail).toBe(
      "Homelab · Doing · In progress · archived",
    );
  });

  it("says a card's status once when its column is named after it", () => {
    const todo = { ...card, column_name: "Todo", status: "todo" as const };
    expect(linkSummary({ kind: "card", deleted: false, card: todo }, 2026).detail).toBe("Homelab · Todo");
  });

  it("marks a deleted record, even one that left nothing behind", () => {
    expect(linkSummary({ kind: "card", deleted: true, card }, 2026).title).toBe("fix NAS backup (deleted)");
    expect(linkSummary({ kind: "reminder", deleted: true }, 2026)).toEqual({ title: "Reminder (deleted)", detail: "" });
  });
});

describe("archivePrompt", () => {
  it("names the reminder that archiving its note deletes", () => {
    expect(archivePrompt(linked({ kind: "reminder", deleted: false, reminder }))).toBe(
      "Archive this note and delete its reminder “call dentist”? The reminder can't be brought back.",
    );
  });

  it("names the card that archiving its note archives", () => {
    expect(archivePrompt(linked({ kind: "card", deleted: false, card }))).toBe(
      "Archive this note and archive its card “fix NAS backup”? Restore the note to bring the card back.",
    );
  });

  it("asks nothing when only the note changes", () => {
    expect(archivePrompt(note("plain"))).toBeNull();
    expect(archivePrompt(linked({ kind: "reminder", deleted: true, reminder }))).toBeNull();
    expect(archivePrompt(linked({ kind: "card", deleted: false, card: { ...card, archived_at: "2026-11-12T00:00:00Z" } }))).toBeNull();
  });
});

const attached = (text: string, kinds: ("image" | "video")[]): Note => ({
  ...note("p", text),
  attachments: kinds.map((kind, i) => ({
    id: `a${i}`,
    kind,
    content_type: kind === "image" ? "image/webp" : "video/mp4",
    size: 10,
    filename: `f${i}`,
    url: `https://s3/f${i}`,
  })),
});

describe("notePreview", () => {
  it("is a plain note's text, or what its attachments are when it has none", () => {
    expect(notePreview(note("a", "buy milk"), 2026)).toBe("buy milk");
    expect(notePreview(attached("", ["image"]), 2026)).toBe("1 image");
    expect(notePreview(attached("", ["image", "image", "video"]), 2026)).toBe("2 images, 1 video");
    expect(notePreview(attached("beach", ["video", "video"]), 2026)).toBe("beach");
  });
});

describe("noteCopyText", () => {
  it("copies only the text of a note with attachments", () => {
    expect(noteCopyText(attached("beach day", ["image"]), 2026)).toBe("beach day");
  });

  it("copies a plain note's text, and a linked note's summary", () => {
    expect(noteCopyText(note("a", "buy milk"), 2026)).toBe("buy milk");
    expect(noteCopyText(linked({ kind: "card", deleted: false, card }), 2026)).toBe("fix NAS backup · Homelab · Doing · In progress");
  });
});

const lunch: Expense = {
  id: "e1",
  description: "Lunch",
  amount: 250,
  currency: "PHP",
  category_id: "food",
  expense_date: "2026-11-12",
  priority: "need",
  status: "posted",
  is_debt: false,
  created_at: "2026-11-12T04:00:00Z",
  updated_at: "2026-11-12T04:00:00Z",
};

const salary: Income = {
  id: "i1",
  description: "Salary",
  amount: "20000.00" as unknown as number,
  currency: "PHP",
  date: "2026-11-15",
  priority: "need",
  status: "posted",
  created_at: "2026-11-12T04:00:00Z",
  updated_at: "2026-11-12T04:00:00Z",
};

const expenseNote = (id: string, recordId: string, deleted = false, expense?: Expense): Note =>
  linked({ kind: "expense", deleted, record_id: recordId, expense });

const category = (id: string) => (id === "food" ? "Food" : undefined);

describe("linkSummary for budget records", () => {
  it("shows an expense's amount and description, then its category and day", () => {
    expect(linkSummary({ kind: "expense", deleted: false, record_id: "e1", expense: lunch }, 2026, category)).toEqual({
      title: "₱250.00 · Lunch",
      detail: "Food · Thu 12 Nov",
    });
  });

  it("shows an income's amount and date, including amounts corefinance sends as text", () => {
    expect(linkSummary({ kind: "income", deleted: false, record_id: "i1", income: salary }, 2026)).toEqual({
      title: "₱20,000.00 · Salary",
      detail: "Sun 15 Nov",
    });
  });

  it("names the kind until the record loads, and marks a deleted one", () => {
    expect(linkSummary({ kind: "expense", deleted: false, record_id: "e1" }, 2026)).toEqual({ title: "Expense", detail: "" });
    expect(linkSummary({ kind: "income", deleted: true, record_id: "i1" }, 2026).title).toBe("Income (deleted)");
    expect(linkSummary({ kind: "expense", deleted: true, record_id: "e1", expense: lunch }, 2026).title).toBe(
      "₱250.00 · Lunch (deleted)",
    );
  });
});




describe("deleteRecordPrompt", () => {
  it("names the expense or income that deleting from the Feed removes for good", () => {
    expect(deleteRecordPrompt(expenseNote("n", "e1", false, lunch))).toBe(
      "Delete the expense \u201cLunch\u201d (\u20b1250.00)? It leaves the budget for good; its note stays in the Feed marked deleted.",
    );
    expect(deleteRecordPrompt(linked({ kind: "income", deleted: false, record_id: "i1" }))).toBe(
      "Delete this income? It leaves the budget for good; its note stays in the Feed marked deleted.",
    );
  });

  it("asks nothing for a record already gone or a note that isn't a budget record's", () => {
    expect(deleteRecordPrompt(expenseNote("n", "e1", true, lunch))).toBeNull();
    expect(deleteRecordPrompt(note("plain"))).toBeNull();
  });
});

describe("canErase", () => {
  it("keeps a live expense or income note: the sync would bring it back", () => {
    expect(canErase(expenseNote("n", "e1", false, lunch))).toBe(false);
    expect(canErase(linked({ kind: "income", deleted: false, record_id: "i1" }))).toBe(false);
  });
  it("erases any other note", () => {
    expect(canErase(note("plain"))).toBe(true);
    expect(canErase(expenseNote("n", "e1", true, lunch))).toBe(true);
    expect(canErase(linked({ kind: "reminder", deleted: false, reminder }))).toBe(true);
    expect(canErase(linked({ kind: "card", deleted: false, card }))).toBe(true);
  });
});

describe("archivePrompt for budget records", () => {
  it("asks nothing: archiving only hides the note", () => {
    expect(archivePrompt(expenseNote("n", "e1", true, lunch))).toBeNull();
  });
});

describe("enterSends", () => {
  const enter = { key: "Enter", shiftKey: false, ctrlKey: false, metaKey: false, isComposing: false, keyCode: 13 };

  it("sends on Enter from a desktop keyboard, but not Shift+Enter or mid-composition", () => {
    expect(enterSends(enter, false)).toBe(true);
    expect(enterSends({ ...enter, shiftKey: true }, false)).toBe(false);
    expect(enterSends({ ...enter, isComposing: true }, false)).toBe(false);
  });

  it("never sends on a plain Enter from a touch device: Enter is a line break there", () => {
    expect(enterSends(enter, true)).toBe(false);
  });

  it("sends on Ctrl+Enter or Cmd+Enter anywhere, for a hardware keyboard on a tablet", () => {
    expect(enterSends({ ...enter, ctrlKey: true }, true)).toBe(true);
    expect(enterSends({ ...enter, metaKey: true }, true)).toBe(true);
    expect(enterSends({ ...enter, metaKey: true }, false)).toBe(true);
  });

  it("doesn't send the Enter that confirms an IME word in Safari (keyCode 229)", () => {
    expect(enterSends({ ...enter, keyCode: 229 }, false)).toBe(false);
    expect(enterSends({ ...enter, ctrlKey: true, isComposing: true }, true)).toBe(false);
  });

  it("ignores every other key", () => {
    expect(enterSends({ ...enter, key: "a" }, false)).toBe(false);
  });
});

describe("feedDays", () => {
  const at = (id: string, posted_at: string, link: NoteLink | null = null): Note => ({
    ...note(id),
    link,
    posted_at,
    origin: link ? "budget" : "feed",
  });
  const now = new Date("2026-11-14T12:00:00");

  it("groups notes by the local day they sit on, naming today and yesterday", () => {
    const days = feedDays(
      [
        at("a", "2026-05-05T12:00:00"),
        at("b", "2026-05-05T18:00:00"),
        at("c", "2026-11-13T09:00:00"),
        at("d", "2026-11-14T08:00:00"),
      ],
      now,
    );
    expect(days.map((d) => [d.label, d.notes.map((n) => n.id)])).toEqual([
      ["Tue, May 5", ["a", "b"]],
      ["Yesterday", ["c"]],
      ["Today", ["d"]],
    ]);
  });

  it("names the year of a day in another year", () => {
    expect(dayLabel(new Date("2025-12-25T12:00:00"), now)).toBe("Thu, Dec 25, 2025");
  });

  it("nets a day's live, posted budget records", () => {
    const exp = { amount: 150, status: "posted", expense_date: "2026-11-13" } as unknown as Expense;
    const inc = { amount: 500, status: "posted", date: "2026-11-13" } as unknown as Income;
    const skipped = { amount: 500, status: "skipped", date: "2026-11-13" } as unknown as Income;
    const notes = [
      at("e", "2026-11-13T09:00:00", { kind: "expense", deleted: false, record_id: "e", expense: exp }),
      at("i", "2026-11-13T09:00:00", { kind: "income", deleted: false, record_id: "i", income: inc }),
      at("s", "2026-11-13T09:00:00", { kind: "income", deleted: false, record_id: "s", income: skipped }),
      at("t", "2026-11-13T09:00:00"),
    ];
    expect(dayNet(notes)).toEqual({ net: 350, any: true });
    expect(dayNet([at("t", "2026-11-13T09:00:00")])).toEqual({ net: 0, any: false });
  });

  it("nets live posted records at their fixed PHP amount, keeping deleted snapshots out", () => {
    const exp = { amount: 100, currency: "USD", amount_php: "6157.30", status: "posted", expense_date: "2026-11-13" } as unknown as Expense;
    const inc = { amount: 500, currency: "PHP", amount_php: "500", status: "posted", date: "2026-11-13" } as unknown as Income;
    const notes = [
      at("e", "2026-11-13T09:00:00", { kind: "expense", deleted: false, record_id: "e", expense: exp }),
      at("i", "2026-11-13T09:00:00", { kind: "income", deleted: false, record_id: "i", income: inc }),
      at("d", "2026-11-13T09:00:00", { kind: "expense", deleted: true, record_id: "d", expense: exp }),
    ];
    expect(dayNet(notes)).toEqual({ net: -5657.3, any: true });
  });
});

describe("replies", () => {
  const reply = (id: string, to: Note | null): Note => ({ ...note(id), reply_to: { deleted: to === null, note: to } });
  const quotes = (data: Parameters<typeof feedNotes>[0]) =>
    feedNotes(data).map((n) => (n.reply_to ? [n.id, n.reply_to.deleted, n.reply_to.note?.text ?? null] : [n.id]));

  it("an edited or archived note changes in every quote of it, keeping its place", () => {
    const data = { ...feed(["a"]), pages: [{ notes: [note("a"), reply("r", note("a"))], older: null }] };
    const edited = { ...note("a", "changed"), archived_at: "2026-11-11T11:00:00Z" };
    const next = replaceNote(data, edited);
    expect(quotes(next)).toEqual([["a"], ["r", false, "changed"]]);
    expect(feedNotes(next)[1].reply_to?.note?.archived_at).toBe("2026-11-11T11:00:00Z");
  });

  it("a quote never nests the quoted note's own quote", () => {
    const data = { ...feed(), pages: [{ notes: [reply("b", note("a")), reply("c", note("b"))], older: null }] };
    const next = replaceNote(data, reply("b", note("a")));
    expect(feedNotes(next)[1].reply_to?.note?.reply_to).toBeNull();
  });

  it("a permanently deleted note leaves its replies quoting nothing", () => {
    const data = { ...feed(), pages: [{ notes: [note("a"), reply("r", note("a"))], older: null }] };
    expect(quotes(removeNote(data, "a"))).toEqual([["r", true, null]]);
  });

  it("a quote's line is the quoted note's preview, or Note deleted", () => {
    expect(quoteLine({ deleted: false, note: note("a", "dinner at 7?") }, 2026)).toBe("dinner at 7?");
    expect(quoteLine({ deleted: true, note: null }, 2026)).toBe("Note deleted");
    const photo = {
      ...note("p", ""),
      attachments: [{ id: "x", kind: "image" as const, content_type: "image/webp", size: 1, filename: "x.webp" }],
    };
    expect(quoteLine({ deleted: false, note: photo }, 2026)).toBe("1 image");
  });
});
