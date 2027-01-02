import { describe, expect, it } from "vitest";
import {
  byCategory,
  byMonth,
  cadencePhrase,
  dueDatesWithin,
  canSkip,
  cleanNotes,
  clockOf,
  ended,
  endedLabel,
  endingOf,
  entryOf,
  hueOf,
  money,
  monthlyTotals,
  nextDue,
  phpTotal,
  recents,
  ruleLabel,
  ruleTotals,
  ruleTotalsText,
  signed,
  skipStatus,
  splitUpcoming,
  usualPriority,
  withHues,
  type Entry,
  type Rule,
} from "./ledger";
import { entryRequest } from "@/hooks/use-ledger";

const entry = (over: Partial<Entry>): Entry => ({
  id: Math.random().toString(36).slice(2),
  kind: "expense",
  description: "x",
  amount: 1,
  currency: "PHP",
  date: "2026-11-01",
  notes: "",
  priority: "want",
  status: "posted",
  createdAt: "2026-11-01T10:00:00Z",
  ...over,
});

const fixedConversion = (amountPHP = 6157.3) => ({
  amountPHP,
  exchangeRate: 61.573,
  rateDate: "2026-07-10",
});

const rule = (over: Partial<Rule>): Rule => ({
  id: "r",
  kind: "expense",
  description: "spotify",
  amount: 85,
  currency: "PHP",
  cadence: "monthly",
  startDate: "2026-02-23",
  notes: "",
  priority: "need",
  active: true,
  ...over,
});

describe("cleanNotes", () => {
  it("hides the backfill marker and its dump line", () => {
    expect(cleanNotes("[backfill:messenger-2026-11] student plan")).toBe("student plan");
    expect(cleanNotes("[backfill:messenger-2026-11] dump L846")).toBe("");
    expect(cleanNotes(undefined)).toBe("");
    expect(cleanNotes("plain note")).toBe("plain note");
  });
});

describe("record time", () => {
  it("reads a record's moment as the wall clock in a zone", () => {
    const e = entryOf("expense", {
      id: "e1",
      description: "late dinner",
      amount: 250,
      currency: "PHP",
      expense_date: "2026-11-24",
      occurred_at: "2026-11-24T15:30:00Z",
      priority: "want",
      status: "posted",
      is_debt: false,
      created_at: "2026-11-24T15:31:00Z",
      updated_at: "2026-11-24T15:31:00Z",
    });
    expect(e.occurredAt).toBe("2026-11-24T15:30:00Z");
    expect(clockOf(e.occurredAt, "Asia/Manila")).toBe("23:30");
    expect(clockOf(e.occurredAt, "UTC")).toBe("15:30");
  });

  it("puts timed entries first within a day, latest first, then untimed ones by entry", () => {
    const untimedFirst = entry({ date: "2026-11-24", createdAt: "2026-11-24T01:00:00Z" });
    const morning = entry({ date: "2026-11-24", occurredAt: "2026-11-24T00:00:00Z", createdAt: "2026-11-24T02:00:00Z" });
    const evening = entry({ date: "2026-11-24", occurredAt: "2026-11-24T12:00:00Z", createdAt: "2026-11-24T03:00:00Z" });
    const untimedLater = entry({ date: "2026-11-24", createdAt: "2026-11-24T04:00:00Z" });
    const nextDay = entry({ date: "2026-11-25", createdAt: "2026-11-25T01:00:00Z" });
    const [month] = byMonth([untimedFirst, morning, evening, untimedLater, nextDay]);
    expect(month.days.flatMap((d) => d.entries)).toEqual([nextDay, evening, morning, untimedLater, untimedFirst]);
  });

  it("has no clock for a record without a time", () => {
    const e = entryOf("income", {
      id: "i1",
      description: "pay",
      amount: 1,
      currency: "PHP",
      date: "2026-11-24",
      occurred_at: null,
      priority: "need",
      status: "posted",
      created_at: "2026-11-24T01:00:00Z",
      updated_at: "2026-11-24T01:00:00Z",
    });
    expect(e.occurredAt).toBeUndefined();
    expect(clockOf(e.occurredAt)).toBeUndefined();
  });
});

describe("entryOf", () => {
  it("maps the fixed conversion fields", () => {
    const e = entryOf("expense", {
      id: "e1",
      description: "gift",
      amount: 100,
      currency: "USD",
      exchange_rate: "61.573",
      amount_php: "6157.3",
      rate_date: "2026-07-10T00:00:00Z",
      expense_date: "2026-07-12",
      priority: "want",
      status: "posted",
      is_debt: false,
      created_at: "2026-07-12T10:00:00Z",
      updated_at: "2026-07-12T10:00:00Z",
    });
    expect(e.conversion?.exchangeRate).toBe(61.573);
    expect(e.conversion?.amountPHP).toBe(6157.3);
    expect(e.conversion?.rateDate).toBe("2026-07-10");
  });

  it("keeps the fixed PHP amount when the rate metadata is incomplete", () => {
    const e = entryOf("expense", {
      id: "e1",
      description: "gift",
      amount: 100,
      currency: "USD",
      amount_php: "6157.3",
      expense_date: "2026-07-12",
      priority: "want",
      status: "posted",
      is_debt: false,
      created_at: "2026-07-12T10:00:00Z",
      updated_at: "2026-07-12T10:00:00Z",
    });
    expect(e.conversion).toBeUndefined();
    expect(e.amountPHP).toBe(6157.3);
  });

  it("leaves a PHP response without conversion fields undefined", () => {
    const e = entryOf("income", {
      id: "i1",
      amount: 500,
      currency: "PHP",
      exchange_rate: "1",
      amount_php: "500",
      rate_date: "2026-11-01T00:00:00Z",
      date: "2026-11-01",
      description: "pay",
      priority: "need",
      status: "posted",
      created_at: "2026-11-01T10:00:00Z",
      updated_at: "2026-11-01T10:00:00Z",
    });
    expect(e.conversion).toBeUndefined();
  });

  it("maps shares and the owner's cost of a fronted bill", () => {
    const e = entryOf("expense", {
      id: "e1",
      description: "dinner",
      amount: 3000,
      currency: "PHP",
      expense_date: "2026-11-10",
      priority: "want",
      status: "posted",
      is_debt: false,
      created_at: "2026-11-10T10:00:00Z",
      updated_at: "2026-11-10T10:00:00Z",
      shares: [
        { id: "s1", name: "Sam", amount: "2000", paid: true, income_id: "i1" },
        { id: "s2", name: "Alex", amount: "500", paid: false },
      ],
      paid_back: "2000",
      still_owed: "500",
      owner_cost: "1000",
    });
    expect(e.shares).toEqual([
      { id: "s1", name: "Sam", amount: 2000, paid: true, incomeId: "i1" },
      { id: "s2", name: "Alex", amount: 500, paid: false, incomeId: undefined },
    ]);
    expect(e.paidBack).toBe(2000);
    expect(e.stillOwed).toBe(500);
    expect(e.ownerCost).toBe(1000);
  });
});

describe("entryRequest", () => {
  it("sends the shares with an expense and not with an income", () => {
    const shares = [{ id: "s1", name: "Sam", amount: 2000 }];
    const expense = entryRequest("expense", {
      description: "dinner",
      amount: 3000,
      currency: "PHP",
      date: "2026-11-10",
      priority: "want",
      notes: "",
      shares,
    });
    expect("shares" in expense ? expense.shares : undefined).toEqual(shares);

    const income = entryRequest("income", {
      description: "pay",
      amount: 3000,
      currency: "PHP",
      date: "2026-11-10",
      priority: "want",
      notes: "",
      shares,
    });
    expect("shares" in income).toBe(false);
  });
});

describe("byCategory", () => {
  const usd = entry({
    date: "2026-11-13",
    categoryId: "gift",
    amount: 100,
    currency: "USD",
    conversion: fixedConversion(),
  });
  const php = entry({ date: "2026-11-13", categoryId: "food", amount: 500 });
  const skipped = entry({ date: "2026-11-10", categoryId: "food", amount: 999, status: "skipped" });
  const otherMonth = entry({ date: "2026-10-10", categoryId: "food", amount: 50 });

  it("totals this month's counted entries at their fixed PHP amount", () => {
    expect(byCategory([usd, php, skipped, otherMonth], "2026-11")).toEqual([
      { categoryId: "gift", total: 6157.3 },
      { categoryId: "food", total: 500 },
    ]);
  });

  it("keeps an entry with no category under undefined", () => {
    expect(byCategory([entry({ date: "2026-11-13", amount: 85 })], "2026-11")).toEqual([
      { categoryId: undefined, total: 85 },
    ]);
  });
});

describe("a date corefinance is done with", () => {
  // coregateway#283, T11: its entry was deleted today, and is never written again.
  it("isn't due any more, though no entry has it", () => {
    const r = { ...rule({}), madeThrough: "2026-11-23" };
    expect(nextDue(r, new Set(), "2026-11-23")).toBe("2026-12-23");
    expect(dueDatesWithin(r, new Set(), "2026-11-23", "2026-12-31")).toEqual(["2026-12-23"]);
  });
});

describe("nextDue", () => {
  it("is the rule's next date on or after today it hasn't made yet", () => {
    expect(nextDue(rule({}), new Set(), "2026-11-14")).toBe("2026-11-23");
    expect(nextDue(rule({}), new Set(["2026-11-23"]), "2026-11-14")).toBe("2026-12-23");
    expect(nextDue(rule({}), new Set(), "2026-11-23")).toBe("2026-11-23");
  });

  it("keeps a monthly rule's day and falls on a short month's last day", () => {
    const r = rule({ startDate: "2026-01-31" });
    expect(nextDue(r, new Set(), "2026-02-01")).toBe("2026-02-28");
    expect(nextDue(r, new Set(), "2026-03-01")).toBe("2026-03-31");
  });

  it("steps weekly and yearly", () => {
    expect(nextDue(rule({ cadence: "weekly", startDate: "2026-11-19" }), new Set(["2026-11-19"]), "2026-11-14")).toBe("2026-11-26");
    expect(nextDue(rule({ cadence: "yearly", startDate: "2025-09-22" }), new Set(), "2026-11-14")).toBe("2027-09-22");
  });

  it("has none for a paused or ended rule", () => {
    expect(nextDue(rule({ active: false }), new Set(), "2026-11-14")).toBeUndefined();
    expect(nextDue(rule({ endDate: "2026-11-20" }), new Set(), "2026-11-14")).toBeUndefined();
    expect(ended(rule({ endDate: "2026-11-13" }), "2026-11-14")).toBe(true);
    expect(ended(rule({ endDate: "2026-11-14" }), "2026-11-14")).toBe(false);
  });
});

describe("endingOf", () => {
  const day = "2026-11-14";
  // after is the rule as it reads back once its ending is saved.
  const after = (r: Rule, made: string[] = []): Rule => {
    const { end_date, is_active } = endingOf(r, new Set(made), day);
    return { ...r, endDate: end_date, active: is_active };
  };

  it.each(["income", "expense"] as const)("ends an %s rule at once, whenever its last entry was or its first would be", (kind) => {
    const cases: [string, Rule, string[], string][] = [
      ["made today's entry, which stays", rule({ kind, startDate: "2026-10-14" }), ["2026-10-14", day], day],
      ["started today", rule({ kind, startDate: day }), [day], day],
      ["last made one before today", rule({ kind, startDate: "2026-10-20" }), ["2026-10-20"], "2026-11-13"],
      ["hasn't started", rule({ kind, startDate: "2026-11-30" }), [], "2026-11-30"],
    ];
    for (const [name, r, made, end] of cases) {
      const over = after(r, made);
      expect(ended(over, day), name).toBe(true);
      expect(nextDue(over, new Set(made), day), name).toBeUndefined();
      expect(over.endDate, name).toBe(end); // never before the start, which corefinance refuses
    }
  });

  it("says when it ended, or that it never started", () => {
    expect(endedLabel(after(rule({ startDate: "2026-10-14" }), [day]), day)).toBe("ended Nov 14, 2026");
    expect(endedLabel(after(rule({ startDate: "2026-11-30" })), day)).toBe("ended before it started");
  });

  it("leaves a paused rule that ends later paused", () => {
    expect(ended(rule({ active: false, endDate: "2026-12-31" }), day)).toBe(false);
    expect(ended(rule({ active: false }), day)).toBe(false);
  });
});

describe("cadencePhrase", () => {
  it("says when a rule repeats", () => {
    expect(cadencePhrase("weekly", "2026-11-19")).toBe("every Thursday");
    expect(cadencePhrase("monthly", "2026-02-23")).toBe("on the 23rd of every month");
    expect(cadencePhrase("monthly", "2026-02-11")).toBe("on the 11th of every month");
    expect(cadencePhrase("yearly", "2025-09-22")).toBe("every Sep 22");
  });
});

describe("ruleTotals", () => {
  it("adds monthly-ish rules per month and yearly ones per year", () => {
    expect(
      ruleTotals([rule({ amount: 85 }), rule({ amount: 1300 }), rule({ cadence: "yearly", amount: 759 })]),
    ).toEqual({
      perMonth: [{ currency: "PHP", amount: 1385 }],
      perYear: [{ currency: "PHP", amount: 759 }],
    });
  });

  it("keeps each currency separate, PHP first then alphabetical", () => {
    expect(
      ruleTotals([
        rule({ amount: 1000, currency: "PHP" }),
        rule({ amount: 5, currency: "USD" }),
        rule({ amount: 3000, currency: "JPY" }),
      ]),
    ).toEqual({
      perMonth: [
        { currency: "PHP", amount: 1000 },
        { currency: "JPY", amount: 3000 },
        { currency: "USD", amount: 5 },
      ],
      perYear: [],
    });
  });

  it("keeps a PHP and JPY set on two lines", () => {
    expect(ruleTotals([rule({ amount: 1000, currency: "PHP" }), rule({ amount: 3000, currency: "JPY" })])).toEqual({
      perMonth: [
        { currency: "PHP", amount: 1000 },
        { currency: "JPY", amount: 3000 },
      ],
      perYear: [],
    });
  });

  it("keeps a PHP and USD set on two lines", () => {
    expect(ruleTotals([rule({ amount: 1000, currency: "PHP" }), rule({ amount: 5, currency: "USD" })])).toEqual({
      perMonth: [
        { currency: "PHP", amount: 1000 },
        { currency: "USD", amount: 5 },
      ],
      perYear: [],
    });
  });

  it("keeps yearly rules in their own currency", () => {
    expect(ruleTotals([rule({ amount: 1000, currency: "PHP" }), rule({ cadence: "yearly", amount: 759, currency: "USD" })])).toEqual({
      perMonth: [{ currency: "PHP", amount: 1000 }],
      perYear: [{ currency: "USD", amount: 759 }],
    });
  });

  it("renders one subtotal per currency, monthly first then yearly", () => {
    expect(
      ruleTotalsText({
        perMonth: [
          { currency: "PHP", amount: 1000 },
          { currency: "JPY", amount: 3000 },
          { currency: "USD", amount: 5 },
        ],
        perYear: [{ currency: "PHP", amount: 759 }],
      }),
    ).toBe("₱1,000/mo + ₱759/yr + ¥3,000/mo + $5/mo");
    expect(ruleTotalsText({ perMonth: [{ currency: "PHP", amount: 1385 }], perYear: [] })).toBe("₱1,385/mo");
    expect(ruleTotalsText({ perMonth: [{ currency: "USD", amount: 5 }], perYear: [{ currency: "PHP", amount: 759 }] })).toBe(
      "₱759/yr + $5/mo",
    );
    expect(ruleTotalsText({ perMonth: [], perYear: [] })).toBe("");
  });
});

describe("monthlyTotals", () => {
  it("keeps a monthly rule's amount", () => {
    expect(monthlyTotals([{ amount: 85, currency: "PHP", cadence: "monthly" }])).toEqual([
      { currency: "PHP", amount: 85 },
    ]);
  });

  it("multiplies daily and weekly rules into their monthly equivalents", () => {
    expect(monthlyTotals([{ amount: 100, currency: "PHP", cadence: "daily" }])).toEqual([
      { currency: "PHP", amount: 3000 },
    ]);
    const weekly = monthlyTotals([{ amount: 500, currency: "PHP", cadence: "weekly" }]);
    expect(weekly[0].amount).toBeCloseTo(2166.6667, 4);
  });

  it("turns seven weekly rules into the production monthly equivalent", () => {
    const weekly = Array.from({ length: 7 }, () => ({ amount: 500, currency: "PHP", cadence: "weekly" as const }));
    expect(monthlyTotals(weekly)[0].amount).toBeCloseTo(15166.6667, 4);
  });

  it("divides a yearly rule into its monthly equivalent", () => {
    expect(monthlyTotals([{ amount: 759, currency: "PHP", cadence: "yearly" }])).toEqual([
      { currency: "PHP", amount: 63.25 },
    ]);
  });

  it("keeps each currency separate", () => {
    const totals = monthlyTotals([
      { amount: 100, currency: "USD", cadence: "daily" },
      { amount: 600, currency: "PHP", cadence: "weekly" },
    ]);
    expect(totals[0]).toEqual({ currency: "PHP", amount: 2600 });
    expect(totals[1]).toEqual({ currency: "USD", amount: 3000 });
  });
});

describe("filters and groups", () => {
  const made = entry({ ruleId: "r", categoryId: "subs", date: "2026-10-23" });
  const hand = entry({ categoryId: "food", date: "2026-11-13", amount: 160 });
  const hand2 = entry({ categoryId: "food", date: "2026-11-13", amount: 40, createdAt: "2026-11-13T12:00:00Z" });
  const skipped = entry({ date: "2026-11-12", status: "skipped", amount: 999 });
  const ahead = entry({ date: "2026-12-15", status: "pending" });

  it("groups oldest first when asked", () => {
    const months = byMonth([hand2, made, hand], true);
    expect(months.map((m) => m.key)).toEqual(["2026-10", "2026-11"]);
    expect(months[1].days[0].entries).toEqual([hand, hand2]);
  });

  it("holds entries dated after today apart, soonest first", () => {
    const { upcoming, past } = splitUpcoming([ahead, hand, entry({ date: "2026-11-20" })], "2026-11-14");
    expect(upcoming.map((e) => e.date)).toEqual(["2026-11-20", "2026-12-15"]);
    expect(past).toEqual([hand]);
  });

  it("groups newest first by month and day, leaving skipped entries out of the totals", () => {
    const months = byMonth([made, hand, skipped, hand2]);
    expect(months.map((m) => [m.key, m.total, m.count])).toEqual([
      ["2026-11", 200, 2],
      ["2026-10", 1, 1],
    ]);
    expect(months[0].days.map((d) => [d.date, d.total])).toEqual([
      ["2026-11-13", 200],
      ["2026-11-12", 0],
    ]);
    expect(months[0].days[0].entries[0]).toBe(hand2);
  });

  it("totals a mixed-currency month and day at each record's fixed PHP amount", () => {
    const usd = entry({
      date: "2026-11-13",
      amount: 100,
      currency: "USD",
      conversion: fixedConversion(),
    });
    const php = entry({ date: "2026-11-13", amount: 500 });
    const months = byMonth([usd, php]);
    expect(months[0].total).toBe(6657.3);
    expect(months[0].days[0].total).toBe(6657.3);
  });

  it("totals a rule's made entries at their fixed PHP amount", () => {
    const usd = entry({
      amount: 100,
      currency: "USD",
      conversion: fixedConversion(),
    });
    const php = entry({ amount: 500 });
    const skipped = entry({ amount: 999, status: "skipped" });
    expect(phpTotal([usd, php, skipped])).toBe(6657.3);
  });

  it("offers the latest distinct hand-made descriptions", () => {
    const r = recents([
      entry({ description: "bus", date: "2026-11-10" }),
      entry({ description: "Bus", date: "2026-11-12" }),
      entry({ description: "spotify", ruleId: "r", date: "2026-11-13" }),
      entry({ description: "dinner", date: "2026-11-11" }),
    ]);
    expect(r.map((x) => x.description)).toEqual(["Bus", "dinner"]);
  });

  it("knows each category's usual priority", () => {
    const m = usualPriority([
      entry({ categoryId: "t", priority: "need" }),
      entry({ categoryId: "t", priority: "need" }),
      entry({ categoryId: "t", priority: "want" }),
    ]);
    expect(m.get("t")).toBe("need");
  });
});

describe("colors and money", () => {
  it("keeps a stored palette color and gives any other category a steady one", () => {
    expect(hueOf({ name: "Food", color: "sky" })).toBe("sky");
    expect(hueOf({ name: "Food", color: "#123456" })).toBe(hueOf({ name: "food" }));
    expect(hueOf(undefined)).toBeUndefined();
  });

  it("gives each category its own color and keeps a stored one", () => {
    const names = ["food", "transportation", "bills & installments", "subscriptions", "shopping", "entertainment"];
    const cats = withHues(names.map((name, i) => ({ id: String(i), name, color: undefined as string | undefined })));
    expect(new Set(cats.map((c) => c.color)).size).toBe(names.length);
    const again = withHues([...names, "gifts"].map((name, i) => ({ id: String(i), name, color: undefined as string | undefined })));
    expect(again.slice(0, names.length).filter((c, i) => c.color !== cats[i].color).length).toBeLessThanOrEqual(1);
    expect(withHues([{ id: "a", name: "x", color: "teal" }])[0].color).toBe("teal");
  });

  it("formats amounts", () => {
    expect(money(1300)).toBe("₱1,300");
    expect(money(85.5)).toBe("₱85.50");
    expect(money(Number.NaN)).toBe("—");
    expect(signed("expense", 85)).toBe("−₱85");
    expect(signed("income", 500, "USD")).toBe("+$500");
  });
});

describe("ruleLabel", () => {
  it("names the rule that made an entry", () => {
    const rules = new Map([["r1", { description: "Spotify subscription" }]]);
    expect(ruleLabel("r1", rules)).toBe("Spotify subscription");
  });

  it("says just rule when the rule is gone", () => {
    expect(ruleLabel("deleted", new Map())).toBe("rule");
  });
});

describe("skipping one date", () => {
  it("is offered for rule entries only", () => {
    expect(canSkip({ source_rule_id: "r1" })).toBe(true);
    expect(canSkip({ source_rule_id: undefined })).toBe(false);
    expect(canSkip({})).toBe(false);
  });

  it("skips a posted or pending entry, and undoing lets its date decide", () => {
    expect(skipStatus("posted")).toBe("skipped");
    expect(skipStatus("pending")).toBe("skipped");
    expect(skipStatus(undefined)).toBe("skipped");
    expect(skipStatus("skipped")).toBeUndefined();
  });
});


describe("dueDatesWithin", () => {
  it("lists every date a rule falls on in a window that it hasn't made yet", () => {
    const daily = rule({ id: "d", cadence: "daily", startDate: "2026-11-01" });
    const made = new Set(["2026-11-15"]);
    expect(dueDatesWithin(daily, made, "2026-11-15", "2026-11-18")).toEqual(["2026-11-16", "2026-11-17", "2026-11-18"]);
  });

  it("stops at the rule's end and finds none for a paused rule", () => {
    const weekly = rule({ id: "w", cadence: "weekly", startDate: "2026-11-02", endDate: "2026-11-16" });
    expect(dueDatesWithin(weekly, new Set(), "2026-11-01", "2026-11-30")).toEqual(["2026-11-02", "2026-11-09", "2026-11-16"]);
    expect(dueDatesWithin(rule({ id: "p", cadence: "daily", startDate: "2026-11-01", active: false }), new Set(), "2026-11-15", "2026-11-21")).toEqual([]);
  });
});
