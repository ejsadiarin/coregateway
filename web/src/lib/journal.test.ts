import { describe, expect, it } from "vitest";
import {
  dateLike,
  describe as describeEntry,
  frontInner,
  frontOf,
  journalDeleteItem,
  journalRenameItem,
  journalWriteItem,
  newEntry,
  queuedJournal,
  splitFront,
  titleOf,
  validName,
  validTag,
  withDate,
  withDay,
  withFrontInner,
  withId,
  withQueuedEntries,
  withTags,
  type JournalEntry,
} from "@/lib/journal";

const now = new Date("2026-12-12T01:05:00Z");

describe("newEntry", () => {
  it("is named and dated as the Templater template makes one, in the owner's zone", () => {
    expect(newEntry("  Rainy day ", now, "Asia/Manila")).toEqual({
      name: "20261212 Rainy day",
      text: "---\ndate: 2026-12-12T9:05\ntags: []\n---\n\n",
    });
    // Before midnight elsewhere: the day is that zone's.
    expect(newEntry("x", now, "America/Los_Angeles").name).toBe("20261211 x");
  });
});

describe("front matter", () => {
  it("splits so head and body make the file again", () => {
    const text = "---\ndate: 2026-12-12T9:05\ntags: [a]\n---\n\nHello\n";
    const { head, body } = splitFront(text);
    expect(head + body).toBe(text);
    expect(body).toBe("\nHello\n");
    expect(splitFront("no front matter")).toEqual({ head: "", body: "no front matter" });
    expect(splitFront("---\nunclosed")).toEqual({ head: "", body: "---\nunclosed" });
  });

  it("reads date and tags inline or as a list", () => {
    expect(frontOf("---\ndate: 2026-12-12T9:05\ntags: [life, \"#goals\"]\n---\n")).toEqual({
      date: "2026-12-12T09:05",
      tags: ["life", "goals"],
    });
    expect(frontOf("---\ndate: 2026-01-02\ntags:\n  - a\n  - b\n---")).toEqual({ date: "2026-01-02T00:00", tags: ["a", "b"] });
    expect(frontOf("plain")).toEqual({ date: "", tags: [] });
  });
});

describe("editing the front matter", () => {
  const older = "---\nid: 20220604 A day\naliases: []\ntags:\n    - Daily\ndate: 2022-06-04T14:37\n---\nBody\n";

  it("writes a date in the shape the file had", () => {
    expect(dateLike("2026-12-12T15:10", "2026-12-13T08:05")).toBe("2026-12-13T08:05");
    expect(dateLike("2026-12-12T9:10", "2026-12-13T08:05")).toBe("2026-12-13T8:05");
    expect(dateLike("2026-12-12T15:10:42", "2026-12-13T08:05")).toBe("2026-12-13T08:05:00");
    expect(dateLike("2026-12-12T15:10:42.123+08:00", "2026-12-13T08:05")).toBe("2026-12-13T08:05:00.000+08:00");
    expect(dateLike('"2026-12-12"', "2026-12-13T00:00")).toBe('"2026-12-13"');
    expect(dateLike('"2026-12-12"', "2026-12-13T08:05")).toBe('"2026-12-13T08:05"');
    expect(dateLike(null, "2026-12-13T08:05")).toBe("2026-12-13T8:05");
  });

  it("sets the date and tags, keeping every other line and the body", () => {
    const t = "---\ndate: 2026-12-12T15:10\ntags: []\n---\n\nHello\n";
    const dated = withDate(t, "2026-12-01T07:30");
    expect(dated).toBe("---\ndate: 2026-12-01T07:30\ntags: []\n---\n\nHello\n");
    const tagged = withTags(dated, ["Memories", "Daily"]);
    expect(tagged).toBe("---\ndate: 2026-12-01T07:30\ntags:\n  - Memories\n  - Daily\n---\n\nHello\n");
    expect(frontOf(tagged)).toEqual({ date: "2026-12-01T07:30", tags: ["Memories", "Daily"] });
    expect(withTags(tagged, [])).toBe(dated);

    // An older entry: its key order, its list indent and its other keys stay.
    const o = withTags(withDate(older, "2022-06-05T09:00"), ["Daily", "Travel"]);
    expect(o).toBe("---\nid: 20220604 A day\naliases: []\ntags:\n    - Daily\n    - Travel\ndate: 2022-06-05T09:00\n---\nBody\n");
  });

  it("adds what is missing, front matter included", () => {
    expect(withDate("Just text\n", "2026-12-12T15:10")).toBe("---\ndate: 2026-12-12T15:10\n---\n\nJust text\n");
    expect(withTags("---\ndate: 2026-12-12T15:10\n---\nx", ["A"])).toBe("---\ndate: 2026-12-12T15:10\ntags:\n  - A\n---\nx");
  });

  it("keeps a CRLF file's line breaks", () => {
    const t = "---\r\ndate: 2026-12-12T15:10\r\ntags: []\r\n---\r\nHi\r\n";
    expect(withTags(t, ["A"])).toBe("---\r\ndate: 2026-12-12T15:10\r\ntags:\r\n  - A\r\n---\r\nHi\r\n");
  });

  it("edits the front matter as text", () => {
    expect(frontInner(older)).toBe("id: 20220604 A day\naliases: []\ntags:\n    - Daily\ndate: 2022-06-04T14:37");
    expect(withFrontInner(older, "date: 2022-06-04T14:37\ntags: []\n")).toBe("---\ndate: 2022-06-04T14:37\ntags: []\n---\nBody\n");
    expect(withFrontInner("Body", "tags: []")).toBe("---\ntags: []\n---\n\nBody");
  });

  it("moves an id that named the entry, and the name's day with the date", () => {
    expect(withId(older, "20220604 A day", "20220605 A day")).toContain("id: 20220605 A day\n");
    expect(withId(older, "something else", "x")).toBe(older);
    expect(withDay("20220604 A day", "2022-06-04T14:37", "2022-06-05T09:00")).toBe("20220605 A day");
    // A name whose day wasn't the date's keeps it.
    expect(withDay("20220601 A day", "2022-06-04T14:37", "2022-06-05T09:00")).toBe("20220601 A day");
    expect(withDay("Loose", "2022-06-04T14:37", "2022-06-05T09:00")).toBe("Loose");
  });

  it("takes tags as Obsidian does", () => {
    expect(validTag("Daily")).toBe(true);
    expect(validTag("trips/2026")).toBe(true);
    expect(validTag("two words")).toBe(false);
    expect(validTag("2026")).toBe(false);
  });
});

describe("names", () => {
  it("part into the day and the title after it", () => {
    expect(titleOf("20261212 A day")).toBe("A day");
    expect(titleOf("Loose")).toBe("Loose");
  });

  it("refuse what coreban refuses", () => {
    for (const n of ["", ".x", "a/b", "a#b", "a[b]", "a|b", "end.", " pad"]) expect(validName(n)).toBe(false);
    expect(validName("20261212 Rain, then sun (finally)")).toBe(true);
    // 200 bytes, as coreban counts: three for each of these.
    expect(validName("雨".repeat(66))).toBe(true);
    expect(validName("雨".repeat(67))).toBe(false);
  });
});

describe("the queue's journal writes", () => {
  const entry = (name: string, date: string): JournalEntry => ({
    name,
    title: titleOf(name),
    date,
    tags: [],
    preview: "",
    modified: "2026-12-01T00:00:00Z",
    size: 1,
  });

  it("go one after another", () => {
    const made = journalWriteItem({ account: "u", name: "20261212 New", text: "t", base: null, queue: [], now, seq: 1 });
    const edit = journalWriteItem({ account: "u", name: "20261212 New", text: "t2", base: "t", queue: [made], now, seq: 2 });
    const move = journalRenameItem({ account: "u", from: "20261212 New", to: "20261212 Newer", queue: [made, edit], now, seq: 3 });
    expect(made.path).toBe("/api/coreban/journal/entries/20261212%20New");
    expect(made.body).toEqual({ text: "t", base: null });
    expect(edit.after).toEqual([made.id]);
    expect(move.after).toEqual([made.id, edit.id]);
    expect(move.path).toBe("/api/coreban/journal/entries/20261212%20New/name");

    const q = queuedJournal([made, edit, move]);
    expect(q.texts.get("20261212 Newer")?.text).toBe("t2");
    expect(q.made.has("20261212 Newer")).toBe(true);
    expect(q.renamedFrom.get("20261212 Newer")).toBe("20261212 New");
  });

  it("show on the list: made, edited and renamed", () => {
    const served = [entry("20261210 Old", "2026-12-10T08:00"), entry("20261211 Mid", "2026-12-11T08:00")];
    const made = journalWriteItem({
      account: "u",
      name: "20261212 Today",
      text: "---\ndate: 2026-12-12T9:05\ntags: [x]\n---\n\nHi\n![[a.png]]\n",
      base: null,
      queue: [],
      now,
      seq: 1,
    });
    const move = journalRenameItem({ account: "u", from: "20261210 Old", to: "20261210 Older", queue: [made], now, seq: 2 });
    const list = withQueuedEntries(served, [made, move]);
    expect(list.map((e) => e.name)).toEqual(["20261212 Today", "20261211 Mid", "20261210 Older"]);
    expect(list[0]).toMatchObject({ title: "Today", date: "2026-12-12T09:05", tags: ["x"], preview: "Hi" });
    expect(withQueuedEntries(served, [])).toBe(served);
  });

  it("hide an entry deleted in the queue, renamed first or not", () => {
    const served = [entry("20261210 Old", "2026-12-10T08:00"), entry("20261211 Mid", "2026-12-11T08:00")];
    const move = journalRenameItem({ account: "u", from: "20261210 Old", to: "20261210 Older", queue: [], now, seq: 1 });
    const del = journalDeleteItem({ account: "u", name: "20261210 Older", queue: [move], now, seq: 2 });
    expect(del).toMatchObject({ method: "DELETE", path: "/api/coreban/journal/entries/20261210%20Older", after: [move.id] });
    expect(withQueuedEntries(served, [move, del]).map((e) => e.name)).toEqual(["20261211 Mid"]);
    // Made again after the delete, it shows again.
    const again = journalWriteItem({ account: "u", name: "20261210 Older", text: "x", base: null, queue: [move, del], now, seq: 3 });
    expect(withQueuedEntries(served, [move, del, again]).map((e) => e.name)).toContain("20261210 Older");
  });

  it("describe an entry without front matter by its name's day", () => {
    expect(describeEntry("20240101 Plain", "text", "2024-01-01T00:00:00Z").date).toBe("2024-01-01T00:00");
  });
});
