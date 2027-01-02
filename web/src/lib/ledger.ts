import { addDays, addMonths, addYears, format, getDate, getDaysInMonth, parseISO, setDate } from "date-fns";
import { ownerToday } from "@/lib/owner-day";
import { addCurrencyAmount, currencyTotals, phpAmount, type CurrencyTotal, type PHPAmountSource } from "./format";
import type { Category, Expense, Income } from "@/types/api";

// The Expenses and Incomes pages share one layout: the rules on top, the
// entries still ahead, then every entry grouped by month and day. This
// file holds the pure parts of it.

export type LedgerKind = "expense" | "income";
export type Cadence = "daily" | "weekly" | "monthly" | "yearly";
export type Priority = "need" | "want" | "savings";

// Conversion is the fixed rate and PHP amount corefinance set when it saved a
// non-PHP entry (ADR-0003). Old responses can lack it.
export interface Conversion {
  exchangeRate: number;
  amountPHP: number;
  rateDate: string; // YYYY-MM-DD
  own?: true; // the owner set it themselves (corefinance ADR-0007)
}

// Share is part of an expense the owner fronted for someone else
// (corefinance#35), in the expense's currency. A paid share is linked to the
// reimbursement income that paid it.
export interface Share {
  id: string;
  name: string;
  amount: number;
  paid: boolean;
  incomeId?: string;
}

// ShareInput is a share as the entry sheet sends it back: an existing share
// keeps its id, a new one may leave it out.
export interface ShareInput {
  id?: string;
  name: string;
  amount: number;
}

// Entry is an expense or an income as these pages show it.
export interface Entry {
  id: string;
  kind: LedgerKind;
  description: string;
  amount: number;
  currency: string;
  // amountPHP is what totals count, even when the rate metadata needed for
  // the conversion label is missing.
  amountPHP?: number;
  conversion?: Conversion;
  date: string; // YYYY-MM-DD
  // occurredAt is when it happened, a UTC moment (RFC 3339); absent for an
  // entry without a time. The date stays what totals count.
  occurredAt?: string;
  categoryId?: string;
  notes: string; // without the backfill marker
  marker?: string; // the backfill marker, kept when the entry is saved again
  priority: Priority;
  status: "pending" | "posted" | "skipped";
  ruleId?: string;
  createdAt: string;
  // An expense the owner fronted for others: who owes what, and the totals
  // in the expense's currency (corefinance#35).
  shares?: Share[];
  paidBack?: number;
  stillOwed?: number;
  ownerCost?: number;
  // Set while the entry is in the Outbox queue (ADR-0009): waiting to
  // send, or couldn't send with corefinance's reason.
  queued?: { state: "waiting" | "refused"; key: string; reason?: string };
  // Set while amountPHP is the device's estimate: corefinance sets the
  // rate for the entry's date when it lands.
  estimated?: true;
}

// Rule is a recurring rule as these pages show it.
export interface Rule {
  id: string;
  kind: LedgerKind;
  description: string;
  amount: number;
  currency: string;
  cadence: Cadence;
  startDate: string;
  endDate?: string;
  categoryId?: string;
  notes: string;
  priority: Priority;
  active: boolean;
  // corefinance wrote its entries up to this date (RawRule).
  madeThrough?: string;
}

// statusOf is a record's status for its date: "pending" means dated after
// today. The stored word was right when it was saved, and nothing changes it
// when the date comes (coregateway#269).
export function statusOf(stored: Entry["status"] | undefined, date: string, now: string = today()): Entry["status"] {
  if (stored === "skipped") return "skipped";
  return date > now ? "pending" : "posted";
}

// REIMBURSEMENT is corefinance's income category for money paid back to the
// owner. Its ids are fixed (corefinance ADR-0002).
export const REIMBURSEMENT = "00000000-0000-4000-8000-000000000204";

const day = (s: string | undefined | null) => (s ? s.slice(0, 10) : "");

// cleanNotes hides the marker the November backfill left on the entries it
// imported ("[backfill:messenger-2026-11] dump L846"); the marker stays in
// the database.
export function cleanNotes(notes?: string | null): string {
  return (notes ?? "")
    .replace(/\[backfill:[^\]]*\]/g, "")
    .replace(/(^|\s)dump L\d+\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// clockOf is an entry's time as HH:mm in timeZone (the device's when not
// given), or undefined for an entry without one.
export function clockOf(occurredAt: string | undefined, timeZone?: string): string | undefined {
  if (!occurredAt) return undefined;
  const at = new Date(occurredAt);
  if (Number.isNaN(at.getTime())) return undefined;
  return new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone }).format(at);
}

export function entryOf(kind: LedgerKind, r: Expense | Income): Entry {
  const currency = r.currency || "PHP";
  const exchangeRate = Number(r.exchange_rate);
  const amountPHP = Number(r.amount_php);
  const rateDate = day(r.rate_date);
  const hasAmountPHP = r.amount_php !== undefined && Number.isFinite(amountPHP) && amountPHP > 0;
  const conversion =
    currency !== "PHP" &&
    hasAmountPHP &&
    r.exchange_rate !== undefined &&
    rateDate &&
    Number.isFinite(exchangeRate) &&
    exchangeRate > 0
      ? { exchangeRate, amountPHP, rateDate, ...(r.own_rate && { own: true as const }) }
      : undefined;
  const shares = kind === "expense" ? sharesOf(r as Expense) : undefined;
  const totals = shares === undefined ? {} : { shares, ...shareTotals(Number(r.amount), shares) };
  return {
    id: r.id,
    kind,
    description: r.description ?? "",
    amount: Number(r.amount),
    currency,
    amountPHP: hasAmountPHP ? amountPHP : undefined,
    conversion,
    date: day("expense_date" in r ? r.expense_date : r.date),
    occurredAt: r.occurred_at || undefined,
    categoryId: r.category_id || undefined,
    notes: cleanNotes(r.notes),
    marker: r.notes?.match(/\[backfill:[^\]]*\]/)?.[0],
    priority: (r.priority as Priority) || "want",
    status: statusOf(r.status, day("expense_date" in r ? r.expense_date : r.date)),
    ruleId: r.source_rule_id || undefined,
    createdAt: r.created_at,
    ...totals,
  };
}

// sharesOf reads an expense's shares from corefinance, or from a queued
// create's request.
export function sharesOf(r: Expense): Share[] | undefined {
  if (!r.shares) return undefined;
  return r.shares.map((s) => ({
    id: s.id,
    name: s.name,
    amount: Number(s.amount),
    paid: !!s.paid,
    incomeId: s.income_id || undefined,
  }));
}

// shareTotals is the owner's side of a bill: paid back, still owed, and what
// it cost them, in the expense's currency.
export function shareTotals(amount: number, shares: Share[]): { paidBack: number; stillOwed: number; ownerCost: number } {
  const paidBack = shares.filter((s) => s.paid).reduce((sum, s) => sum + s.amount, 0);
  const stillOwed = shares.filter((s) => !s.paid).reduce((sum, s) => sum + s.amount, 0);
  return { paidBack, stillOwed, ownerCost: amount - paidBack };
}

// costPHP is what an expense cost the owner in pesos: the bill less the shares
// paid back, at the bill's own rate, as corefinance's reports count it
// (its ADR-0005 and expense_owner_costs view).
export function costPHP(record: PHPAmountSource, shares: Share[] | undefined): number {
  const php = phpAmount(record);
  const amount = Number(record.amount);
  const { paidBack } = shareTotals(amount, shares ?? []);
  if (paidBack === 0) return php;
  return paidBack >= amount ? 0 : Math.round((php - paidBack * (php / amount)) * 100) / 100;
}

// totalPHP is what an entry adds to a total: an expense at the owner's cost,
// and an income unless it is money paid back, which Money doesn't count as
// income either (coregateway#282).
export function totalPHP(e: Entry): number {
  if (e.kind === "expense") return costPHP(e, e.shares);
  return e.categoryId === REIMBURSEMENT ? 0 : phpAmount(e);
}

// paidShareIncomes are the incomes that paid a share. Its bill is counted at
// the owner's cost, so a day that adds up both would count the money twice.
export function paidShareIncomes(expenses: Entry[]): Set<string> {
  return new Set(expenses.flatMap((e) => (e.shares ?? []).flatMap((s) => (s.paid && s.incomeId ? [s.incomeId] : []))));
}

// RawRule is a rule as corefinance lists it.
export interface RawRule {
  id: string;
  amount: number | string;
  currency: string;
  description: string;
  category_id?: string | null;
  notes?: string | null;
  recurring_type: string;
  start_date: string;
  end_date?: string | null;
  priority?: string | null;
  is_active?: boolean;
  // The last date corefinance wrote the rule's entries up to. A date it has
  // passed is never written again, though its entry was deleted.
  materialized_through?: string | null;
}

export function ruleOf(kind: LedgerKind, r: RawRule): Rule {
  return {
    id: r.id,
    kind,
    description: r.description,
    amount: Number(r.amount),
    currency: r.currency || "PHP",
    cadence: r.recurring_type as Cadence,
    startDate: day(r.start_date),
    endDate: day(r.end_date) || undefined,
    categoryId: r.category_id || undefined,
    notes: cleanNotes(r.notes),
    priority: (r.priority as Priority) || "want",
    active: r.is_active ?? true,
    madeThrough: day(r.materialized_through) || undefined,
  };
}

const ymd = (d: Date) => format(d, "yyyy-MM-dd");
export const today = ownerToday;

// nthDue is a rule's nth date from its start. A monthly or yearly rule
// keeps its start day and falls on a short month's last day, as the
// worker does (corefinance materialize.DueDates).
function nthDue(start: Date, cadence: Cadence, n: number): Date {
  switch (cadence) {
    case "daily":
      return addDays(start, n);
    case "weekly":
      return addDays(start, 7 * n);
    case "monthly": {
      const m = addMonths(setDate(start, 1), n);
      return setDate(m, Math.min(getDate(start), getDaysInMonth(m)));
    }
    case "yearly": {
      const y = addYears(setDate(start, 1), n);
      return setDate(y, Math.min(getDate(start), getDaysInMonth(y)));
    }
  }
}

// written is whether corefinance is done with a rule's date.
const written = (rule: Rule, date: string) => rule.madeThrough !== undefined && date <= rule.madeThrough;

// withDueDates pairs each rule with the dates it falls on in the window that
// it hasn't made an entry for yet.
export function withDueDates(
  rules: Rule[],
  entries: Pick<Entry, "ruleId" | "date">[],
  from: string,
  until: string,
): (Rule & { dates: string[] })[] {
  const madeByRule = new Map<string, Set<string>>();
  for (const entry of entries) {
    if (!entry.ruleId) continue;
    const made = madeByRule.get(entry.ruleId) ?? new Set<string>();
    made.add(entry.date);
    madeByRule.set(entry.ruleId, made);
  }
  return rules.map((rule) => ({
    ...rule,
    dates: dueDatesWithin(rule, madeByRule.get(rule.id) ?? new Set(), from, until),
  }));
}

// nextDue is the first date on or after `from` the rule is due that it
// hasn't made an entry for yet (a skipped date has an entry too), or
// undefined once it has ended. A paused rule has no next date.
export function nextDue(rule: Rule, made: Set<string>, from: string = today()): string | undefined {
  if (!rule.active || !rule.startDate) return undefined;
  const start = parseISO(rule.startDate);
  for (let n = 0; n < 5000; n++) {
    const d = ymd(nthDue(start, rule.cadence, n));
    if (rule.endDate && d > rule.endDate) return undefined;
    if (d >= from && !written(rule, d) && !made.has(d)) return d;
  }
  return undefined;
}

// dueDatesWithin is every date from `from` to `until` (inclusive) the rule
// is due that it hasn't made an entry for yet, as nextDue counts them. A
// paused rule has none.
export function dueDatesWithin(rule: Rule, made: Set<string>, from: string, until: string): string[] {
  if (!rule.active || !rule.startDate) return [];
  const start = parseISO(rule.startDate);
  const out: string[] = [];
  for (let n = 0; n < 5000; n++) {
    const d = ymd(nthDue(start, rule.cadence, n));
    if (d > until || (rule.endDate && d > rule.endDate)) break;
    if (d >= from && !written(rule, d) && !made.has(d)) out.push(d);
  }
  return out;
}

// ruleLabel names the rule that made an entry, or says just "rule" when
// that rule is gone.
export const ruleLabel = (ruleId: string, rules: Map<string, Pick<Rule, "description">>) =>
  rules.get(ruleId)?.description || "rule";

// ended tells a rule that is over: its last date has passed, or it was ended
// by hand (endingOf) today or before it started.
export function ended(rule: Rule, from: string = today()): boolean {
  if (!rule.endDate) return false;
  if (rule.endDate < from) return true;
  return !rule.active && (rule.endDate === from || rule.endDate === rule.startDate);
}

// endingOf is what ending a rule by hand saves. Its last date is today when
// it has made today's entry, so that entry stays, else yesterday; but never
// before its start, which corefinance refuses. Those dates alone can still
// read as running (or, before the start, make an entry), so it is also
// switched off.
export function endingOf(rule: Rule, made: Set<string>, from: string = today()): { end_date: string; is_active: false } {
  const last = made.has(from) ? from : ymd(addDays(parseISO(from), -1));
  return { end_date: last < rule.startDate ? rule.startDate : last, is_active: false };
}

// endedLabel says when a rule that is over ended.
export const endedLabel = (rule: Rule, from: string = today()) =>
  rule.endDate! > from ? "ended before it started" : `ended ${format(parseISO(rule.endDate!), "MMM d, yyyy")}`;

export function cadenceLabel(c: Cadence): string {
  return { daily: "Daily", weekly: "Weekly", monthly: "Monthly", yearly: "Yearly" }[c];
}

function ordinal(n: number): string {
  const s = n % 100 >= 11 && n % 100 <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th";
  return `${n}${s}`;
}

// cadencePhrase says when a rule repeats: "every Thursday", "on the 23rd
// of every month".
export function cadencePhrase(c: Cadence, start: string): string {
  const d = parseISO(start);
  switch (c) {
    case "daily":
      return "every day";
    case "weekly":
      return `every ${format(d, "EEEE")}`;
    case "monthly":
      return `on the ${ordinal(getDate(d))} of every month`;
    case "yearly":
      return `every ${format(d, "MMM d")}`;
  }
}

export interface RuleTotals {
  perMonth: CurrencyTotal[];
  perYear: CurrencyTotal[];
}

const MONTHLY_FACTOR: Record<Cadence, number> = {
  daily: 30,
  weekly: 52 / 12,
  monthly: 1,
  yearly: 1 / 12,
};

export interface MonthlyProjection {
  amount: number | string;
  currency: string;
  cadence: Cadence;
}

// monthlyAmount is what a rule comes to in a month, in its own currency.
export const monthlyAmount = (rule: Pick<Rule, "amount" | "cadence">) => rule.amount * MONTHLY_FACTOR[rule.cadence];

// monthlyTotals converts each rule to a monthly equivalent before adding it,
// one currency at a time.
export function monthlyTotals(rules: MonthlyProjection[]): CurrencyTotal[] {
  const byCurrency = new Map<string, number>();
  for (const rule of rules) {
    addCurrencyAmount(byCurrency, rule.currency, Number(rule.amount) * MONTHLY_FACTOR[rule.cadence]);
  }
  return currencyTotals(byCurrency);
}

// perMonth and perYear add up what the active rules come to, one currency at
// a time. PHP-only sets keep the single line they had before.
export function ruleTotals(rules: Rule[]): RuleTotals {
  const perYear = new Map<string, number>();
  for (const r of rules) {
    if (r.cadence === "yearly") addCurrencyAmount(perYear, r.currency, r.amount);
  }
  const rounded = (totals: CurrencyTotal[]) =>
    totals.map((t) => ({ ...t, amount: Math.round(t.amount) })).filter((t) => t.amount !== 0);
  return {
    perMonth: rounded(monthlyTotals(rules.filter((r) => r.cadence !== "yearly"))),
    perYear: rounded(currencyTotals(perYear)),
  };
}

// ruleTotalsText says what those totals come to: one line per currency,
// monthly rules first, then yearly ones. It keeps the ledger's money
// formatting so PHP-only rules look exactly as they did before.
export function ruleTotalsText(totals: RuleTotals): string {
  return [
    ...totals.perMonth.map((t) => ({ ...t, suffix: "/mo", period: 0 })),
    ...totals.perYear.map((t) => ({ ...t, suffix: "/yr", period: 1 })),
  ]
    .sort((a, b) => {
      if (a.currency !== b.currency) {
        if (a.currency === "PHP") return -1;
        if (b.currency === "PHP") return 1;
        return a.currency.localeCompare(b.currency);
      }
      return a.period - b.period;
    })
    .map((t) => `${money(t.amount, t.currency)}${t.suffix}`)
    .join(" + ");
}

// upcoming are the entries dated after today; the rest are history.
export function splitUpcoming(entries: Entry[], from: string = today()): { upcoming: Entry[]; past: Entry[] } {
  const upcoming: Entry[] = [];
  const past: Entry[] = [];
  for (const e of entries) (e.date > from ? upcoming : past).push(e);
  upcoming.sort((a, b) => a.date.localeCompare(b.date));
  return { upcoming, past };
}

// counted tells an entry that adds to a total: a skipped one doesn't, nor
// one corefinance refused (it never reached the budget).
export const counted = (e: Entry) => e.status !== "skipped" && e.queued?.state !== "refused";

// phpTotal adds what the counted entries come to in PHP (totalPHP).
export function phpTotal(entries: Entry[]): number {
  let total = 0;
  for (const e of entries) if (counted(e)) total += totalPHP(e);
  return total;
}

// canSkip tells a record that can be skipped for its date alone: a rule
// entry. A record typed by hand is deleted instead.
export const canSkip = (r: { source_rule_id?: string | null }) => !!r.source_rule_id;

// skipStatus is the status to save to skip an entry, or to undo a skip:
// undefined lets its date decide between posted and pending.
export const skipStatus = (current: Entry["status"] | undefined): Entry["status"] | undefined =>
  current === "skipped" ? undefined : "skipped";

export interface DayGroup {
  date: string;
  total: number;
  entries: Entry[];
}

export interface MonthGroup {
  key: string; // YYYY-MM
  total: number;
  count: number;
  days: DayGroup[];
}

// newestFirst orders entries newest day first; within a day, timed entries
// latest first, then untimed ones latest entered first (as corefinance
// lists them).
export function newestFirst(a: Entry, b: Entry): number {
  if (a.date !== b.date) return b.date.localeCompare(a.date);
  if (a.occurredAt && b.occurredAt) {
    const d = Date.parse(b.occurredAt) - Date.parse(a.occurredAt);
    if (d !== 0) return d;
  } else if (a.occurredAt || b.occurredAt) {
    return a.occurredAt ? -1 : 1;
  }
  return b.createdAt.localeCompare(a.createdAt);
}

// byMonth groups entries newest first: months, then days, then within a day
// as newestFirst orders them; oldest turns all of it round.
export function byMonth(entries: Entry[], oldest = false): MonthGroup[] {
  const sorted = [...entries].sort(oldest ? (a, b) => newestFirst(b, a) : newestFirst);
  const months: MonthGroup[] = [];
  for (const e of sorted) {
    const key = e.date.slice(0, 7);
    let m = months[months.length - 1];
    if (!m || m.key !== key) months.push((m = { key, total: 0, count: 0, days: [] }));
    let d = m.days[m.days.length - 1];
    if (!d || d.date !== e.date) m.days.push((d = { date: e.date, total: 0, entries: [] }));
    d.entries.push(e);
    if (counted(e)) {
      const amount = totalPHP(e);
      d.total += amount;
      m.total += amount;
      m.count++;
    }
  }
  return months;
}

export interface CategoryTotal {
  categoryId?: string;
  total: number;
}

// byCategory groups one month's counted entries by category, biggest PHP
// total first. An entry without a category stays under undefined.
export function byCategory(entries: Entry[], month: string): CategoryTotal[] {
  const by = new Map<string, number>();
  for (const e of entries) {
    if (!counted(e) || !e.date.startsWith(month)) continue;
    const key = e.categoryId ?? "";
    by.set(key, (by.get(key) ?? 0) + totalPHP(e));
  }
  return [...by.entries()]
    .map(([id, total]) => ({ categoryId: id || undefined, total }))
    .filter((row) => row.total !== 0)
    .sort((a, b) => b.total - a.total);
}

export interface Recent {
  description: string;
  amount: number;
  categoryId?: string;
  priority: Priority;
}

// recents are the latest distinct descriptions entered by hand, for the
// new-entry sheet to offer.
export function recents(entries: Entry[], n = 6): Recent[] {
  const seen = new Set<string>();
  const out: Recent[] = [];
  const sorted = [...entries].sort(newestFirst);
  for (const e of sorted) {
    const key = e.description.trim().toLowerCase();
    if (!key || e.ruleId || seen.has(key)) continue;
    seen.add(key);
    out.push({ description: e.description, amount: e.amount, categoryId: e.categoryId, priority: e.priority });
    if (out.length === n) break;
  }
  return out;
}

// usualPriority is the priority most entries in each category carry, so a
// category picked for a new entry brings its usual priority along.
export function usualPriority(entries: Entry[]): Map<string, Priority> {
  const counts = new Map<string, Record<Priority, number>>();
  for (const e of entries) {
    if (!e.categoryId) continue;
    const c = counts.get(e.categoryId) ?? { need: 0, want: 0, savings: 0 };
    c[e.priority]++;
    counts.set(e.categoryId, c);
  }
  const out = new Map<string, Priority>();
  for (const [id, c] of counts) {
    out.set(id, (Object.keys(c) as Priority[]).reduce((a, b) => (c[b] > c[a] ? b : a)));
  }
  return out;
}

// The colors a category can take, the most distinct first. Green stays
// out: it means Need and income.
export const PALETTE = ["amber", "sky", "violet", "rose", "teal", "lime", "fuchsia", "blue", "orange", "yellow", "pink"] as const;
export type Hue = (typeof PALETTE)[number];

const isHue = (c?: string | null): c is Hue => !!c && (PALETTE as readonly string[]).includes(c.toLowerCase());

function hash(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}

// withHues gives each category a color of its own: a stored palette color
// stays; the others, in name order, take the color their name points to
// or the next one no other category has. Adding a category rarely moves
// another's color.
export function withHues<C extends Pick<Category, "id" | "name" | "color">>(categories: C[]): C[] {
  const taken = new Set<string>(categories.filter((c) => isHue(c.color)).map((c) => c.color!.toLowerCase()));
  const hues = new Map<string, Hue>();
  for (const c of [...categories].sort((a, b) => a.name.localeCompare(b.name))) {
    if (isHue(c.color)) continue;
    const start = hash(c.name.toLowerCase()) % PALETTE.length;
    let hue: Hue = PALETTE[start];
    for (let i = 0; i < PALETTE.length; i++) {
      const h = PALETTE[(start + i) % PALETTE.length];
      if (!taken.has(h)) {
        hue = h;
        break;
      }
    }
    taken.add(hue);
    hues.set(c.id, hue);
  }
  return categories.map((c) => (hues.has(c.id) ? { ...c, color: hues.get(c.id) } : c));
}

export function hueOf(category?: Pick<Category, "name" | "color">): Hue | undefined {
  if (!category) return undefined;
  if (isHue(category.color)) return category.color.toLowerCase() as Hue;
  return PALETTE[hash(category.name.toLowerCase()) % PALETTE.length];
}

// money formats an amount the way these pages show it: ₱1,300 or ₱85.50.
export function money(amount: number, currency = "PHP"): string {
  if (!Number.isFinite(amount)) return "—";
  const symbol = { PHP: "₱", USD: "$", EUR: "€", JPY: "¥" }[currency] ?? `${currency} `;
  const whole = Number.isInteger(Math.round(amount * 100) / 100) && amount % 1 === 0;
  return (
    symbol +
    Math.abs(amount).toLocaleString("en-US", { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 })
  );
}

// signed puts the sign of the kind in front: −₱85 for an expense, +₱500
// for an income.
export const signed = (kind: LedgerKind, amount: number, currency?: string) =>
  `${kind === "expense" ? "−" : "+"}${money(amount, currency)}`;
