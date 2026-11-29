import { describe, expect, it } from "vitest";
import { recordItems } from "@/lib/outbox-records";
import { waitingTotals } from "@/lib/waiting-totals";
import type { OutboxItem } from "@/lib/outbox";
import type { RateSeries } from "@/lib/exchange";

const now = new Date("2026-11-29T01:00:00.000Z");
const request = {
  description: "Lunch",
  amount: 250,
  currency: "PHP",
  category_id: "c1",
  priority: "need",
  recurring_type: "one-time",
  status: "posted",
  expense_date: "2026-11-29",
  is_debt: false,
};
const incomeRequest = { ...request, description: "Salary", amount: 20000, date: "2026-11-28", expense_date: undefined };

const items = (kind: "expense" | "income", request: Record<string, unknown>, id: string) =>
  recordItems({
    account: "u1",
    kind,
    id,
    request: request as never,
    now,
    seq: () => 0,
    zone: "Asia/Manila",
    tagIds: [],
    today: "2026-11-29",
  });

describe("waitingTotals", () => {
  it("adds waiting records by kind, and keeps refused ones out", () => {
    const expense = items("expense", request, "e1").map((i) =>
      i.kind === "record" ? { ...i, state: "refused" as const } : i,
    );
    const income = items("income", incomeRequest, "i1");
    expect(waitingTotals([...expense, ...income])).toEqual({ income: 20000, expense: 0, net: 20000, count: 1 });
  });

  it("counts only the records inside the window", () => {
    const before = items("expense", { ...request, expense_date: "2026-11-20" }, "e1");
    const inside = items("expense", request, "e2");
    expect(waitingTotals([...before, ...inside], { from: "2026-11-29", to: "2026-11-29" })).toMatchObject({
      expense: 250,
      count: 1,
    });
  });

  it("counts a foreign record at the device's estimate", () => {
    const series: RateSeries = { base: "PHP", rates: { "2026-11-28": { USD: 0.02 } } };
    const foreign = recordItems({
      account: "u1",
      kind: "expense",
      id: "e1",
      request: { ...request, currency: "USD", amount: 10 } as never,
      now,
      seq: () => 0,
      zone: "Asia/Manila",
      tagIds: [],
      rates: series,
      today: "2026-11-29",
    });
    expect(waitingTotals(foreign).expense).toBeCloseTo(500);
  });

  it("takes one kind alone", () => {
    const both: OutboxItem[] = [...items("expense", request, "e1"), ...items("income", incomeRequest, "i1")];
    expect(waitingTotals(both, { kind: "expense" })).toMatchObject({ expense: 250, income: 0, net: -250 });
  });
});
