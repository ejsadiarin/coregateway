import { describe, expect, it } from "vitest";
import { NO_FILTER, activeCount, byPrice, datePresets, filterEntries, filterRules, matchesWords, priceLabel, sortRules, type RuleView } from "./ledger-filter";
import type { Entry, Rule } from "./ledger";

const entry = (over: Partial<Entry>): Entry => ({
  id: over.description ?? "x",
  kind: "expense",
  description: "x",
  amount: 100,
  currency: "PHP",
  date: "2026-12-10",
  notes: "",
  priority: "want",
  status: "posted",
  createdAt: "2026-12-10T10:00:00Z",
  ...over,
});

const ramen = entry({ description: "Ramen", amount: 1300, currency: "JPY", amountPHP: 518, categoryId: "food", date: "2026-12-20" });
const jeep = entry({ description: "Jeep", amount: 15, categoryId: "ride" });
const music = entry({ description: "Spotify", amount: 85, categoryId: "subs", ruleId: "r", notes: "family plan", date: "2026-11-23" });
const unrated = entry({ description: "Mystery", amount: 5, currency: "USD" });
const all = [ramen, jeep, music, unrated];

const names = (e: Entry) => ({
  category: { food: "Food", ride: "Transport", subs: "Subscriptions" }[e.categoryId ?? ""],
  tags: e === ramen ? [{ id: "t1", name: "japan" }] : [],
});
const found = (f: Partial<typeof NO_FILTER>) => filterEntries(all, { ...NO_FILTER, ...f }, names).map((e) => e.description);

describe("filterEntries", () => {
  it("keeps everything without a filter", () => expect(found({})).toHaveLength(4));

  it.each([
    ["a name, any case", "RAMEN", ["Ramen"]],
    ["notes", "family", ["Spotify"]],
    ["a category", "transport", ["Jeep"]],
    ["a tag", "#japan", ["Ramen"]],
    ["an amount as typed", "1300", ["Ramen"]],
    ["an amount as shown", "1,300", ["Ramen"]],
    ["a currency", "jpy", ["Ramen"]],
    ["every word, in any field", "food ramen", ["Ramen"]],
    ["words that aren't all there", "food jeep", []],
  ])("searches %s", (_, query, want) => expect(found({ query })).toEqual(want));

  it("compares prices in pesos and leaves out one without a peso amount", () => {
    expect(found({ min: 500, max: 600 })).toEqual(["Ramen"]);
    expect(found({ min: 1000 })).toEqual([]);
    expect(found({ max: 85 })).toEqual(["Jeep", "Spotify"]);
  });

  it("filters by source, dates, categories and tags", () => {
    expect(found({ source: "rule" })).toEqual(["Spotify"]);
    expect(found({ source: "hand", categoryIds: ["food", "subs"] })).toEqual(["Ramen"]);
    expect(found({ from: "2026-12-10", to: "2026-12-10" })).toEqual(["Jeep", "Mystery"]);
    expect(found({ tagIds: ["t1", "t2"] })).toEqual(["Ramen"]);
  });
});

it("sorts by peso amount, the unpriced last either way", () => {
  expect(byPrice(all, "highest").map((e) => e.description)).toEqual(["Ramen", "Spotify", "Jeep", "Mystery"]);
  expect(byPrice(all, "lowest").map((e) => e.description)).toEqual(["Jeep", "Spotify", "Ramen", "Mystery"]);
});

describe("rules", () => {
  const view = (description: string, php: number | undefined, next?: string): RuleView => ({
    rule: { id: description, description, amount: 10, currency: "PHP", cadence: "monthly", notes: "", categoryId: "subs" } as Rule,
    category: "Subscriptions",
    php,
    next,
  });
  const rules = [view("Netflix", 549, "2027-01-05"), view("iCloud", undefined, "2027-01-02"), view("Gym", 1500)];
  const names = (v: RuleView[]) => v.map((r) => r.rule.description);

  it("sorts by next due, price or name", () => {
    expect(names(sortRules(rules, "next"))).toEqual(["iCloud", "Netflix", "Gym"]);
    expect(names(sortRules(rules, "highest"))).toEqual(["Gym", "Netflix", "iCloud"]);
    expect(names(sortRules(rules, "name"))).toEqual(["Gym", "iCloud", "Netflix"]);
  });

  it("filters by words and price, keeping the unpriced without a range", () => {
    expect(filterRules(rules, NO_FILTER)).toHaveLength(3);
    expect(names(filterRules(rules, { ...NO_FILTER, max: 1000 }))).toEqual(["Netflix"]);
    expect(names(filterRules(rules, { ...NO_FILTER, query: "gym monthly" }))).toEqual(["Gym"]);
  });
});

it("counts each kind of filter once and not the search", () => {
  expect(activeCount({ ...NO_FILTER, query: "x" })).toBe(0);
  expect(activeCount({ query: "", source: "rule", categoryIds: ["a", "b"], tagIds: [], min: 1, max: 2 })).toBe(3);
});

it("labels", () => {
  expect(priceLabel(100, 500)).toBe("₱100 – ₱500");
  expect(priceLabel(5000)).toBe("₱5,000 and up");
  expect(priceLabel(undefined, 100)).toBe("Up to ₱100");
  expect(matchesWords("  ", [])).toBe(true);
  // January's "last month" is last year's December.
  expect(datePresets(new Date(2027, 0, 31))[1]).toEqual({ label: "Last month", from: "2026-12-01", to: "2026-12-31" });
});
