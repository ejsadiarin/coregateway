import { endOfMonth, format, startOfMonth, subMonths } from "date-fns";
import { money, newestFirst, type Entry, type Rule } from "./ledger";
import { phpAmount } from "./format";

// What the Expenses and Incomes pages search, filter and sort by
// (coregateway#263). Prices are compared in pesos, so a yen entry and a peso
// one answer to the same range.

export type Source = "all" | "rule" | "hand";

export interface LedgerFilter {
  query: string;
  source: Source;
  categoryIds: string[]; // any of them; empty for all
  tagIds: string[]; // any of them; empty for all
  min?: number; // pesos
  max?: number;
  from?: string; // YYYY-MM-DD, inclusive
  to?: string;
}

export const NO_FILTER: LedgerFilter = { query: "", source: "all", categoryIds: [], tagIds: [] };

export type EntrySort = "newest" | "oldest" | "highest" | "lowest";
export type RuleSort = "next" | "highest" | "lowest" | "name";

// matchesWords tells whether every word typed is somewhere in the texts.
export function matchesWords(query: string, texts: (string | undefined)[]): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const hay = texts.filter(Boolean).join("\n").toLowerCase();
  return words.every((w) => hay.includes(w));
}

// amountTexts is an amount as someone might type it: 1300, 1,300 or ₱1,300.
const amountTexts = (amount: number, currency: string) => [String(amount), money(amount, currency), currency];

// inRange is false for an amount without a peso value once a range is set.
const inRange = (php: number, f: LedgerFilter) =>
  (f.min === undefined || php >= f.min) && (f.max === undefined || php <= f.max);

export interface EntryNames {
  category?: string;
  tags: { id: string; name: string }[];
  rule?: string;
}

export function filterEntries(entries: Entry[], f: LedgerFilter, namesOf: (e: Entry) => EntryNames): Entry[] {
  return entries.filter((e) => {
    if (f.source !== "all" && (f.source === "rule") !== !!e.ruleId) return false;
    if (f.categoryIds.length > 0 && !f.categoryIds.includes(e.categoryId ?? "")) return false;
    if (f.from && e.date < f.from) return false;
    if (f.to && e.date > f.to) return false;
    if (!inRange(phpAmount(e), f)) return false;
    if (f.tagIds.length === 0 && !f.query.trim()) return true;
    const names = namesOf(e);
    if (f.tagIds.length > 0 && !names.tags.some((t) => f.tagIds.includes(t.id))) return false;
    return matchesWords(f.query, [
      e.description,
      e.notes,
      names.category,
      names.rule,
      ...names.tags.map((t) => `#${t.name}`),
      ...amountTexts(e.amount, e.currency),
    ]);
  });
}

// byPrice orders entries by their peso amount, the latest first among equals.
// One without a peso amount goes last either way.
export function byPrice(entries: Entry[], sort: "highest" | "lowest"): Entry[] {
  const price = (e: Entry) => {
    const php = phpAmount(e);
    return Number.isFinite(php) ? php : undefined;
  };
  return [...entries].sort((a, b) => comparePrices(price(a), price(b), sort) || newestFirst(a, b));
}

function comparePrices(a: number | undefined, b: number | undefined, sort: "highest" | "lowest"): number {
  if (a === undefined || b === undefined) return Number(a === undefined) - Number(b === undefined);
  return sort === "highest" ? b - a : a - b;
}

// RuleView is a rule with what the Recurring view shows beside it.
export interface RuleView {
  rule: Rule;
  category?: string;
  php?: number; // one payment in pesos, at the latest rate
  next?: string; // YYYY-MM-DD
}

// filterRules applies what a rule can answer to: words, categories and price.
export function filterRules(rules: RuleView[], f: LedgerFilter): RuleView[] {
  return rules.filter(
    ({ rule, category, php }) =>
      (f.categoryIds.length === 0 || f.categoryIds.includes(rule.categoryId ?? "")) &&
      inRange(php ?? Number.NaN, f) &&
      matchesWords(f.query, [rule.description, rule.notes, category, rule.cadence, ...amountTexts(rule.amount, rule.currency)]),
  );
}

export function sortRules(rules: RuleView[], sort: RuleSort): RuleView[] {
  const byName = (a: RuleView, b: RuleView) => a.rule.description.localeCompare(b.rule.description);
  return [...rules].sort((a, b) => {
    if (sort === "name") return byName(a, b);
    if (sort === "next") return (a.next ?? "9").localeCompare(b.next ?? "9") || byName(a, b);
    return comparePrices(a.php, b.php, sort) || byName(a, b);
  });
}

// activeCount is how many kinds of filter are on, the search aside.
export function activeCount(f: LedgerFilter): number {
  return [
    f.source !== "all",
    f.categoryIds.length > 0,
    f.tagIds.length > 0,
    f.min !== undefined || f.max !== undefined,
    !!f.from || !!f.to,
  ].filter(Boolean).length;
}

// forRules is the part of a filter the Recurring view uses.
export const forRules = (f: LedgerFilter): LedgerFilter => ({ ...NO_FILTER, query: f.query, categoryIds: f.categoryIds, min: f.min, max: f.max });

export function priceLabel(min?: number, max?: number): string {
  if (min !== undefined && max !== undefined) return `${money(min)} – ${money(max)}`;
  return min !== undefined ? `${money(min)} and up` : `Up to ${money(max ?? 0)}`;
}

export function datesLabel(from?: string, to?: string): string {
  const day = (d: string) => format(new Date(`${d}T00:00:00`), "MMM d, yyyy");
  const preset = datePresets().find((p) => p.from === from && p.to === to);
  if (preset) return preset.label;
  if (from && to) return from === to ? day(from) : `${day(from)} – ${day(to)}`;
  return from ? `Since ${day(from)}` : `Until ${day(to ?? "")}`;
}

export function datePresets(now = new Date()): { label: string; from: string; to: string }[] {
  const ymd = (d: Date) => format(d, "yyyy-MM-dd");
  const last = subMonths(now, 1);
  return [
    { label: "This month", from: ymd(startOfMonth(now)), to: ymd(endOfMonth(now)) },
    { label: "Last month", from: ymd(startOfMonth(last)), to: ymd(endOfMonth(last)) },
    { label: "This year", from: `${now.getFullYear()}-01-01`, to: `${now.getFullYear()}-12-31` },
  ];
}
