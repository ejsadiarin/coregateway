import { describe, expect, it } from "vitest";
import { partsOf, primary } from "@/lib/outbox";
import { byMonth } from "@/lib/ledger";
import { pesoEstimate, recordItems, waitingEntries, waitingRecordNotes, withWaiting, zonedMoment } from "@/lib/outbox-records";
import { recordEditItem } from "@/lib/outbox-edits";
import type { Expense } from "@/types/api";
import type { Note } from "@/types/feed";
import type { Entry } from "@/lib/ledger";
import type { RateSeries } from "@/lib/exchange";

const now = new Date("2026-11-29T01:00:00.000Z");

const request = {
  description: "Lunch",
  amount: 250,
  currency: "PHP",
  category_id: "c1",
  priority: "need" as const,
  recurring_type: "one-time" as const,
  status: "posted" as const,
  expense_date: "2026-11-29",
  time: "09:00",
  is_debt: false,
};

const base = {
  account: "u1",
  kind: "expense" as const,
  id: "e1",
  request,
  now,
  seq: () => 0,
  zone: "Asia/Manila",
  tagIds: [] as string[],
};

describe("recordItems", () => {
  it("creates the record with the web's id and when it was made, then syncs its note", () => {
    const [record, sync] = recordItems({ ...base, today: "2026-11-29" });
    expect(record).toMatchObject({
      key: "u1:e1",
      id: "e1",
      kind: "record",
      method: "POST",
      path: "/api/budget/expenses",
      body: { ...request, id: "e1", edited_at: "2026-11-29T01:00:00.000Z" },
      after: [],
      state: "waiting",
    });
    // The note goes only once corefinance has the record (coreban ADR-0005).
    expect(sync).toMatchObject({
      kind: "record-sync",
      method: "POST",
      path: "/api/coreban/notes/sync",
      after: ["e1"],
      body: {
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        records: [{ kind: "expense", id: "e1", date: "2026-11-29", posted_at: expect.any(String), timed: true }],
      },
    });
    expect(Date.parse((sync.body as { records: { posted_at: string }[] }).records[0].posted_at)).toBe(
      Date.parse("2026-11-29T01:00:00Z"),
    );
  });

  it("tags the record once it is there", () => {
    const items = recordItems({ ...base, today: "2026-11-29", tagIds: ["t1", "t2"] });
    const tags = items.filter((i) => i.kind === "record-tag");
    expect(tags.map((t) => [t.path, t.body, t.after])).toEqual([
      ["/api/budget/expenses/e1/tags", { tag_id: "t1" }, ["e1", "t1"]],
      ["/api/budget/expenses/e1/tags", { tag_id: "t2" }, ["e1", "t2"]],
    ]);
  });

  it("posts a Feed capture's own note after the record, then places it", () => {
    const items = recordItems({ ...base, today: "2026-11-29", noteId: "n1" });
    const note = items.find((i) => i.kind === "record-note")!;
    expect(note).toMatchObject({
      id: "n1",
      path: "/api/coreban/notes",
      body: { id: "n1", link: { kind: "expense", id: "e1" }, posted_at: "2026-11-29T01:00:00.000Z" },
      after: ["e1"],
    });
    expect(items.find((i) => i.kind === "record-sync")?.after).toEqual(["n1"]);
  });

  it("leaves a record dated after today to a later sync", () => {
    const items = recordItems({ ...base, today: "2026-11-28" });
    expect(items.map((i) => i.kind)).toEqual(["record"]);
  });

  it("sends an income to incomes", () => {
    const { expense_date: _, is_debt: __, ...rest } = request;
    const [record] = recordItems({
      ...base,
      kind: "income",
      request: { ...rest, date: "2026-11-29" },
      today: "2026-11-29",
    });
    expect(record.path).toBe("/api/budget/incomes");
  });
});

describe("partsOf", () => {
  it("names the tags, note and sync that go with a record, not a reply that waits for a note", () => {
    const items = recordItems({ ...base, today: "2026-11-29", noteId: "n1", tagIds: ["t1"] });
    const reply = { ...items[0], key: "u1:r", id: "r", kind: "note" as const, after: ["n1"] };
    expect(
      partsOf([...items, reply], items[0])
        .map((i) => i.kind)
        .sort(),
    ).toEqual(["record-note", "record-sync", "record-tag"]);
  });
});

describe("primary", () => {
  it("counts what the owner made, and a part only once it is refused", () => {
    const items = recordItems({ ...base, today: "2026-11-29", tagIds: ["t1"] });
    expect(primary(items).map((i) => i.kind)).toEqual(["record"]);
    const refused = items.map((i) => (i.kind === "record-tag" ? { ...i, state: "refused" as const } : i));
    expect(primary(refused).map((i) => i.kind)).toEqual(["record", "record-tag"]);
  });
});

describe("totals", () => {
  it("count waiting records, not refused ones", () => {
    const [record] = recordItems({ ...base, today: "2026-11-29" });
    const [waiting] = waitingEntries([record], "expense");
    const [refused] = waitingEntries([{ ...record, state: "refused" }], "expense");
    expect(byMonth([waiting])[0].total).toBe(250);
    expect(byMonth([refused])[0].total).toBe(0);
  });
});

describe("zonedMoment", () => {
  it("reads a wall-clock time in a zone", () => {
    expect(zonedMoment("2026-11-29", "09:00", "Asia/Manila")).toBe("2026-11-29T01:00:00.000Z");
    expect(zonedMoment("2026-07-01", "09:30", "America/New_York")).toBe("2026-07-01T13:30:00.000Z");
    expect(zonedMoment("2026-11-29", "09:00", "UTC")).toBe("2026-11-29T09:00:00.000Z");
  });
});

describe("pesoEstimate", () => {
  const series: RateSeries = {
    base: "EUR",
    rates: { "2026-11-27": { PHP: 60, USD: 1.2 }, "2026-11-28": { PHP: 66, USD: 1.1 } },
  };

  it("converts with the latest rate saved on the device", () => {
    expect(pesoEstimate(10, "USD", series)).toBeCloseTo(600);
    expect(pesoEstimate(10, "EUR", series)).toBeCloseTo(660);
  });

  it("uses the rate of the record's date, or the latest for one before the series", () => {
    expect(pesoEstimate(10, "USD", series, "2026-11-27")).toBeCloseTo(500);
    expect(pesoEstimate(10, "USD", series, "2026-12-05")).toBeCloseTo(600);
    expect(pesoEstimate(10, "USD", series, "2026-01-01")).toBeCloseTo(600);
  });

  it("has nothing without rates for the currency", () => {
    expect(pesoEstimate(10, "JPY", series)).toBeUndefined();
    expect(pesoEstimate(10, "USD", undefined)).toBeUndefined();
  });
});

describe("waitingEntries", () => {
  it("shows the latest edit still waiting behind the create", () => {
    const items = recordItems({ ...base, today: "2026-11-29" });
    const edited = { ...request, id: "e1", description: "Dinner", amount: 300 } as unknown as Expense;
    const edit = recordEditItem({
      account: "u1",
      kind: "expense",
      changes: { description: "Dinner", amount: 300 },
      record: edited,
      now: new Date("2026-11-29T02:00:00.000Z"),
      seq: 9,
    });
    const [entry] = waitingEntries([...items, edit], "expense");
    expect(entry).toMatchObject({ description: "Dinner", amount: 300, queued: { state: "waiting" } });
  });

  it("shows a waiting record as the entry it will be, marked", () => {
    const items = recordItems({ ...base, today: "2026-11-29" });
    const [e] = waitingEntries(items, "expense");
    expect(e).toMatchObject({
      id: "e1",
      kind: "expense",
      description: "Lunch",
      amount: 250,
      currency: "PHP",
      date: "2026-11-29",
      occurredAt: "2026-11-29T01:00:00.000Z",
      categoryId: "c1",
      status: "posted",
      queued: { state: "waiting", key: "u1:e1" },
    });
    expect(waitingEntries(items, "income")).toEqual([]);
  });

  it("counts a foreign record at the device's estimate, marked as such", () => {
    const series: RateSeries = { base: "PHP", rates: { "2026-11-28": { USD: 0.02 } } };
    const items = recordItems({
      ...base,
      today: "2026-11-29",
      request: { ...request, currency: "USD", amount: 10 },
      rates: series,
    });
    const [e] = waitingEntries(items, "expense");
    expect(e.amountPHP).toBeCloseTo(500);
    expect(e.estimated).toBe(true);
  });

  it("counts a foreign record with no saved rate as nothing yet", () => {
    const items = recordItems({ ...base, today: "2026-11-29", request: { ...request, currency: "USD", amount: 10 } });
    const [e] = waitingEntries(items, "expense");
    expect(e.amountPHP).toBe(0);
    expect(e.estimated).toBe(true);
  });

  it("carries a refusal", () => {
    const [record] = recordItems({ ...base, today: "2026-11-29" });
    const [e] = waitingEntries([{ ...record, state: "refused", reason: "pick another category" }], "expense");
    expect(e.queued).toEqual({ state: "refused", reason: "pick another category", key: "u1:e1" });
  });
});

describe("withWaiting", () => {
  it("adds waiting entries until corefinance lists them", () => {
    const served = { id: "e0" } as Entry;
    const waiting = { id: "e1" } as Entry;
    expect(withWaiting([served], [waiting]).map((e) => e.id)).toEqual(["e0", "e1"]);
    expect(withWaiting([served, { id: "e1" } as Entry], [waiting]).map((e) => e.id)).toEqual(["e0", "e1"]);
    expect(withWaiting([served], [])).toEqual([served]);
  });
});

describe("waitingRecordNotes", () => {
  const served = (over: Partial<Note> = {}): Note => ({
    id: "n0",
    text: "",
    link: null,
    archived_at: null,
    posted_at: "2026-11-28T04:00:00.000Z",
    origin: "feed",
    created_at: "2026-11-28T04:00:00.000Z",
    updated_at: "2026-11-28T04:00:00.000Z",
    ...over,
  });

  it("shows a queued record's note, built from the record, where the sync will put it", () => {
    const items = recordItems({ ...base, today: "2026-11-29" });
    const [w] = waitingRecordNotes(items, []);
    expect(w.item.kind).toBe("record");
    expect(w.note).toMatchObject({
      id: "queued-note:e1",
      text: "",
      origin: "budget",
      archived_at: null,
      link: { kind: "expense", deleted: false, record_id: "e1", expense: { id: "e1", description: "Lunch", amount: 250 } },
    });
    // Its own time (09:00 in Manila) on its own date.
    expect(Date.parse(w.note.posted_at)).toBe(Date.parse("2026-11-29T01:00:00Z"));
  });

  it("shows the record's latest waiting edit, as the budget pages do", () => {
    const items = recordItems({ ...base, today: "2026-11-29" });
    const edited = { ...(items[0].shows as { record: Expense }).record, amount: 300 };
    const edit = recordEditItem({ account: "u1", kind: "expense", changes: { amount: 300 }, record: edited, now: new Date("2026-11-29T02:00:00Z"), seq: 99 });
    const [w] = waitingRecordNotes([...items, edit], []);
    expect(w.note.link).toMatchObject({ expense: { amount: 300 } });
  });

  it("takes a Feed capture's own note id, so the Feed's copy replaces it", () => {
    const items = recordItems({ ...base, today: "2026-11-29", noteId: "n1" });
    const [w] = waitingRecordNotes(items, []);
    expect(w.note).toMatchObject({ id: "n1", origin: "feed" });
  });

  it("stays after the record has sent, while its note is still on the way", () => {
    const items = recordItems({ ...base, today: "2026-11-29", noteId: "n1" }).filter((i) => i.kind !== "record");
    const [w] = waitingRecordNotes(items, []);
    expect(w.note.link).toMatchObject({ record_id: "e1", expense: { description: "Lunch" } });
    expect(w.item.kind).toBe("record-note");
  });

  it("keeps the capture's note id after its note has sent, until the sync places it", () => {
    const items = recordItems({ ...base, today: "2026-11-29", noteId: "n1" }).filter(
      (i) => i.kind !== "record" && i.kind !== "record-note",
    );
    const [w] = waitingRecordNotes(items, []);
    expect(w.note.id).toBe("n1");
    expect(w.note.origin).toBe("feed");
    expect(w.item.kind).toBe("record-sync");
  });

  it("gives way to the Feed's own note of the record", () => {
    const items = recordItems({ ...base, today: "2026-11-29" });
    const own = served({ id: "x", link: { kind: "expense", deleted: false, record_id: "e1" } });
    expect(waitingRecordNotes(items, [own])).toEqual([]);
    const capture = recordItems({ ...base, today: "2026-11-29", noteId: "n1" });
    expect(waitingRecordNotes(capture, [served({ id: "n1" })])).toEqual([]);
  });

  it("shows nothing for a record dated after today: its note waits for its date", () => {
    expect(waitingRecordNotes(recordItems({ ...base, today: "2026-11-28" }), [])).toEqual([]);
  });

  it("counts a foreign record at the device's estimate", () => {
    const series: RateSeries = { base: "PHP", rates: { "2026-11-28": { USD: 0.02 } } };
    const items = recordItems({
      ...base,
      today: "2026-11-29",
      request: { ...request, currency: "USD", amount: 10 },
      rates: series,
    });
    const link = waitingRecordNotes(items, [])[0].note.link as { expense: { amount_php: number } };
    expect(link.expense.amount_php).toBeCloseTo(500);
  });

  it("carries a refused record, for its Retry and Discard", () => {
    const items = recordItems({ ...base, today: "2026-11-29" }).map((i) =>
      i.kind === "record" ? { ...i, state: "refused" as const, reason: "no" } : i,
    );
    const [w] = waitingRecordNotes(items, []);
    expect(w.item).toMatchObject({ kind: "record", state: "refused" });
  });
});
