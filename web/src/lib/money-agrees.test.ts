import { describe, expect, it } from "vitest";
import { dayNet } from "./feed";
import { monthDays } from "./feed-rail";
import { REIMBURSEMENT, byCategory, byMonth, costPHP, entryOf, paidShareIncomes, phpTotal, statusOf } from "./ledger";
import type { Expense, Income } from "@/types/api";
import type { Note } from "@/types/feed";

// The audit's example (coregateway#282): a 3,000 dinner, 2,000 of it paid back.
const dinner = {
  id: "e",
  amount: 3000,
  currency: "PHP",
  amount_php: 3000,
  expense_date: "2026-01-05",
  category_id: "food",
  status: "posted",
  created_at: "",
  shares: [{ id: "s", name: "Ana", amount: 2000, paid: true, income_id: "i" }],
} as unknown as Expense;
const back = { id: "i", amount: 2000, currency: "PHP", amount_php: 2000, date: "2026-01-05", category_id: REIMBURSEMENT, status: "posted", created_at: "" } as unknown as Income;
const note = (id: string, link: object) => ({ id, text: "", link, posted_at: "2026-01-05T09:00:00" }) as unknown as Note;

describe("a shared bill counts as the owner's cost everywhere", () => {
  const [e, i] = [entryOf("expense", dinner), entryOf("income", back)];

  it("in the totals, months and categories of Expenses and Incomes", () => {
    expect(phpTotal([e])).toBe(1000);
    expect(byMonth([e])[0]).toMatchObject({ total: 1000, days: [{ total: 1000 }] });
    expect(byCategory([e], "2026-01")).toEqual([{ categoryId: "food", total: 1000 }]);
    expect(phpTotal([i])).toBe(0);
    expect(byCategory([i], "2026-01")).toEqual([]);
  });

  it("in the Feed's day heading and calendar, without counting the payment again", () => {
    const paid = paidShareIncomes([e]);
    expect(paid).toEqual(new Set(["i"]));
    const notes = [note("a", { kind: "expense", deleted: false, record_id: "e", expense: dinner }), note("b", { kind: "income", deleted: false, record_id: "i", income: back })];
    expect(dayNet(notes, paid)).toEqual({ net: -1000, any: true });
    expect(monthDays("2026-01", [e, i], new Set(), "2026-01-15", 0).find((d) => d?.day === 5)?.net).toBe(-1000);
  });

  it("at the bill's own rate, and nothing once all of it is paid back", () => {
    const share = (amount: number) => [{ id: "s", name: "Ana", amount, paid: true }];
    expect(costPHP({ amount: 100, currency: "USD", amount_php: 6157.3 }, share(40))).toBe(3694.38);
    expect(costPHP({ amount: 100, currency: "USD", amount_php: 6157.3 }, share(100))).toBe(0);
    expect(costPHP({ amount: 100, currency: "PHP" }, [{ id: "s", name: "Ana", amount: 40, paid: false }])).toBe(100);
  });
});

describe("statusOf (coregateway#269)", () => {
  it("goes by the date, not the word stored when it was saved", () => {
    expect(statusOf("pending", "2026-12-30", "2026-12-29")).toBe("pending");
    expect(statusOf("pending", "2026-12-30", "2026-12-30")).toBe("posted");
    expect(statusOf("posted", "2026-12-31", "2026-12-30")).toBe("pending");
    expect(statusOf("skipped", "2026-12-30", "2026-12-31")).toBe("skipped");
  });
});
