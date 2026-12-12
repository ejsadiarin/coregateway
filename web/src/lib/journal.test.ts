import { describe, expect, it } from "vitest";
import {
  describe as describeEntry,
  frontOf,
  journalDeleteItem,
  journalRenameItem,
  journalWriteItem,
  newEntry,
  queuedJournal,
  renamed,
  splitFront,
  titleOf,
  validName,
  withQueuedEntries,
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

describe("names", () => {
  it("keep the day when the title changes", () => {
    expect(titleOf("20261212 A day")).toBe("A day");
    expect(titleOf("Loose")).toBe("Loose");
    expect(renamed("20261212 A day", " Better ")).toBe("20261212 Better");
  });

  it("refuse what coreban refuses", () => {
    for (const n of ["", ".x", "a/b", "a#b", "a[b]", "a|b", "end.", " pad"]) expect(validName(n)).toBe(false);
    expect(validName("20261212 Rain, then sun (finally)")).toBe(true);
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
