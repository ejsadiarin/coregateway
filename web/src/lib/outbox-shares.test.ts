import { describe, expect, it } from "vitest";
import { partsOf, sendable } from "@/lib/outbox";
import {
  cancelledTick,
  madeIncomeId,
  queuedSharePaid,
  sharePaidItem,
  undoOfSharePaid,
  untickPending,
  withIncomeId,
  withQueuedEntryShares,
  withQueuedShares,
} from "@/lib/outbox-shares";
import type { Entry, Share } from "@/lib/ledger";

const at = (s: number) => new Date(Date.UTC(2026, 11, 12, 9, 0, s));
const tick = (shareId: string, paid: boolean, s: number, over: { expenseId?: string; incomeId?: string } = {}) =>
  sharePaidItem({
    account: "u1",
    expenseId: over.expenseId ?? "e1",
    shareId,
    paid,
    date: "2026-12-12",
    incomeId: over.incomeId,
    now: at(s),
    seq: s,
  });

const shares: Share[] = [
  { id: "s1", name: "hannah", amount: 295, paid: false },
  { id: "s2", name: "maxy", amount: 295, paid: true, incomeId: "i2" },
];

describe("sharePaidItem", () => {
  it("is the share's PUT, dated when paid, after the expense", () => {
    const paid = tick("s1", true, 1);
    expect(paid).toMatchObject({
      kind: "record-share-paid",
      method: "PUT",
      path: "/api/budget/expenses/e1/shares/s1/paid",
      body: { paid: true, date: "2026-12-12" },
      after: ["e1"],
    });
    expect(tick("s2", false, 2, { incomeId: "i2" }).body).toEqual({ paid: false });
  });

  it("waits for the expense's create while it is queued, and goes with it", () => {
    const create = { ...tick("x", true, 0), id: "e1", key: "u1:e1", kind: "record" as const, after: [] };
    const paid = tick("s1", true, 1);
    expect(sendable([create, paid], Date.now()).map((i) => i.id)).toEqual(["e1"]);
    expect(partsOf([create, paid], create)).toEqual([paid]);
  });
});

describe("withQueuedShares", () => {
  it("shows each share as its latest waiting tick says", () => {
    const items = [tick("s1", true, 1), tick("s2", false, 2), tick("s1", false, 3), tick("s1", true, 4)];
    expect(withQueuedShares(shares, items, "e1").map((s) => s.paid)).toEqual([true, false]);
  });

  it("leaves shares as served when nothing waits for them, or a tick was refused", () => {
    expect(withQueuedShares(shares, [tick("s1", true, 1, { expenseId: "e2" })], "e1")).toBe(shares);
    const refused = { ...tick("s1", true, 1), state: "refused" as const };
    expect(withQueuedShares(shares, [refused], "e1")).toBe(shares);
    expect(queuedSharePaid([refused], "e1").size).toBe(0);
  });
});

describe("withQueuedEntryShares", () => {
  it("recounts an expense's totals with its waiting ticks", () => {
    const entry = { id: "e1", amount: 1475, shares, paidBack: 295, stillOwed: 295, ownerCost: 1180 } as Entry;
    const [shown] = withQueuedEntryShares([entry], [tick("s1", true, 1)]);
    expect(shown).toMatchObject({ paidBack: 590, stillOwed: 0, ownerCost: 885 });
  });
});

describe("cancelledTick", () => {
  it("is the waiting opposite tick of the same share", () => {
    const paid = tick("s1", true, 1);
    expect(cancelledTick([paid], "e1", "s1", false)).toBe(paid);
    expect(cancelledTick([tick("s1", false, 1)], "e1", "s1", true)?.id).toContain(":unpaid:");
  });

  it("is nothing for another share or expense, a tick that agrees, or a refused one", () => {
    expect(cancelledTick([tick("s2", true, 1)], "e1", "s1", false)).toBeUndefined();
    expect(cancelledTick([tick("s1", true, 1, { expenseId: "e2" })], "e1", "s1", false)).toBeUndefined();
    expect(cancelledTick([tick("s1", true, 1)], "e1", "s1", true)).toBeUndefined();
    expect(cancelledTick([{ ...tick("s1", true, 1), state: "refused" }], "e1", "s1", false)).toBeUndefined();
  });
});

describe("a tick paid that has sent", () => {
  const answer = { id: "e1", shares: [{ id: "s1", income_id: "i9" }, { id: "s2", income_id: null }] };

  it("reads the reimbursement it made", () => {
    expect(madeIncomeId(tick("s1", true, 1), answer)).toBe("i9");
    expect(madeIncomeId(tick("s2", true, 1), answer)).toBeUndefined();
    expect(madeIncomeId(tick("s1", false, 1), answer)).toBeUndefined();
  });

  it("gives that reimbursement to the share's waiting unticks only", () => {
    const paid = tick("s1", true, 1);
    const untick = tick("s1", false, 2);
    const other = tick("s2", false, 3);
    const changed = withIncomeId([paid, untick, other], paid, "i9");
    expect(changed.map((i) => i.key)).toEqual([untick.key]);
    expect(changed[0].shows).toMatchObject({ income_id: "i9" });
    expect(withIncomeId(changed, paid, "i9")).toEqual([]);
  });

  it("knows an untick waits to take it back", () => {
    const paid = tick("s1", true, 1);
    expect(untickPending([paid, tick("s1", false, 2)], paid)).toBe(true);
    expect(untickPending([paid, tick("s2", false, 2)], paid)).toBe(false);
  });
});

describe("undoOfSharePaid", () => {
  it("unticks a tick paid that landed after it was cancelled, with the reimbursement it made", () => {
    const undo = undoOfSharePaid(tick("s1", true, 1), { shares: [{ id: "s1", income_id: "i9" }] }, at(5), 7)!;
    expect(undo).toMatchObject({ path: "/api/budget/expenses/e1/shares/s1/paid", body: { paid: false } });
    expect(undo.shows).toMatchObject({ paid: false, income_id: "i9" });
  });

  it("ticks again an untick that landed after it was cancelled, dated by corefinance", () => {
    expect(undoOfSharePaid(tick("s1", false, 1), { shares: [] }, at(5), 7)!.body).toEqual({ paid: true });
  });

  it("is nothing for another kind of write", () => {
    expect(undoOfSharePaid({ ...tick("s1", true, 1), kind: "note", shows: undefined }, null, at(5), 7)).toBeUndefined();
  });
});
