/**
 * Central money/number formatting for budget surfaces.
 *
 * Single source of truth: Intl.NumberFormat('en-PH').
 * - formatPeso: grouping + 2 decimals, currency symbol from row (fallback PHP)
 * - formatSigned: +/- prefix for income/expense ledger amounts
 * - formatRate: percentages with 1 decimal
 * - formatCount: plain grouped integers
 * - phpAmount: the PHP amount a record contributes to a total
 * - currency totals: per-currency grouping for rule projections
 *
 * The API sometimes returns amounts as strings (e.g. "100.00"), so every
 * helper coerces via Number() first and renders "—" on NaN.
 */

const pesoCache = new Map<string, Intl.NumberFormat>();
const countFmt = new Intl.NumberFormat("en-PH");

function pesoFormatter(currency: string): Intl.NumberFormat {
  const key = currency || "PHP";
  let fmt = pesoCache.get(key);
  if (!fmt) {
    try {
      fmt = new Intl.NumberFormat("en-PH", {
        style: "currency",
        currency: key,
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
    } catch {
      // Unknown currency code — fall back to PHP symbol with grouped decimals.
      fmt = new Intl.NumberFormat("en-PH", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
    }
    pesoCache.set(key, fmt);
  }
  return fmt;
}

function toNumber(value: unknown): number | null {
  const n = Number(value);
  return Number.isNaN(n) ? null : n;
}

/** e.g. 10000 → "₱10,000.00". Currency taken from the row; falls back to PHP. */
// formatBytes is a file size for a person: 0 B, 850 KB, 1.4 MB.
export function formatBytes(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const power = Math.min(units.length - 1, Math.floor(Math.log(value) / Math.log(1024)));
  const amount = value / 1024 ** power;
  return `${amount.toFixed(power === 0 ? 0 : 1)} ${units[power]}`;
}

export function formatPeso(value: unknown, currency = "PHP"): string {
  const n = toNumber(value);
  if (n === null) return "—";
  const fmt = pesoFormatter(currency || "PHP");
  const formatted = fmt.format(n);
  // Fallback path (unknown code) has no symbol — prefix manually.
  if (/^[0-9]/.test(formatted.trim())) return `₱${formatted}`;
  return formatted;
}

export interface PHPAmountSource {
  amount: number | string;
  currency?: string;
  amountPHP?: number;
  amount_php?: number | string | null;
  conversion?: { amountPHP: number };
}

/**
 * The PHP amount a record counts as in a total: its fixed conversion, or its
 * original amount when it is already PHP. A non-PHP record without a fixed
 * amount is a data error; return NaN rather than count its original number
 * as pesos.
 */
export function phpAmount(record: PHPAmountSource): number {
  if (record.conversion) return record.conversion.amountPHP;
  if (record.amountPHP !== undefined && Number.isFinite(record.amountPHP)) return record.amountPHP;
  if (record.amount_php !== undefined && record.amount_php !== null) {
    const php = Number(record.amount_php);
    if (Number.isFinite(php)) return php;
  }
  const currency = (record.currency?.trim() || "PHP").toUpperCase();
  return currency === "PHP" ? Number(record.amount) : Number.NaN;
}

/** One currency's subtotal in a projection. */
export interface CurrencyTotal {
  currency: string;
  amount: number;
}

/**
 * Adds one amount to its currency's running total. A blank currency means
 * PHP; a non-finite amount is ignored.
 */
export function addCurrencyAmount(
  byCurrency: Map<string, number>,
  currency: string | undefined,
  amount: number | string,
): void {
  const value = Number(amount);
  if (!Number.isFinite(value)) return;
  const code = (currency?.trim() || "PHP").toUpperCase();
  byCurrency.set(code, (byCurrency.get(code) ?? 0) + value);
}

/**
 * Reads the running totals back PHP first, then alphabetically by ISO code.
 * A zero subtotal is left out unless keepZero is set.
 */
export function currencyTotals(byCurrency: Map<string, number>, keepZero = false): CurrencyTotal[] {
  return [...byCurrency.entries()]
    .filter(([, amount]) => keepZero || amount !== 0)
    .map(([currency, amount]) => ({ currency, amount }))
    .sort((a, b) => {
      if (a.currency === "PHP") return -1;
      if (b.currency === "PHP") return 1;
      return a.currency.localeCompare(b.currency);
    });
}

/**
 * Groups rows that carry an amount and currency into one subtotal per
 * currency, PHP first then alphabetical. Rule projections use this because a
 * rule has no fixed PHP amount until it materialises (ADR-0003); saved
 * records still total through phpAmount.
 */
export function totalsByCurrency(
  rows: { amount: number | string; currency?: string }[],
): CurrencyTotal[] {
  const byCurrency = new Map<string, number>();
  for (const row of rows) addCurrencyAmount(byCurrency, row.currency, row.amount);
  return currencyTotals(byCurrency);
}

/**
 * Subtracts the expense totals from the income totals, keeping each
 * currency on its own line.
 */
export function netCurrencyTotals(
  income: CurrencyTotal[],
  expenses: CurrencyTotal[],
): CurrencyTotal[] {
  const byCurrency = new Map<string, number>();
  for (const t of income) addCurrencyAmount(byCurrency, t.currency, t.amount);
  for (const t of expenses) addCurrencyAmount(byCurrency, t.currency, -t.amount);
  // Keep a currency that appears on either side even when its net is zero,
  // so a mixed projection does not collapse to one line.
  return currencyTotals(byCurrency, true);
}

/** Signed ledger amount: income → "+₱10,000.00", expense → "-₱10,000.00". */
export function formatSigned(
  value: unknown,
  type: "income" | "expense",
  currency = "PHP",
): string {
  const n = toNumber(value);
  if (n === null) return "—";
  const prefix = type === "income" ? "+" : "-";
  return `${prefix}${formatPeso(Math.abs(n), currency)}`;
}

/** e.g. 12.345 → "12.3%". */
export function formatRate(value: unknown, digits = 1): string {
  const n = toNumber(value);
  if (n === null) return "—";
  return `${n.toFixed(digits)}%`;
}

/** e.g. 1234 → "1,234". */
export function formatCount(value: unknown): string {
  const n = toNumber(value);
  if (n === null) return "—";
  return countFmt.format(Math.trunc(n));
}

export type RecurringType =
  | "one-time"
  | "daily"
  | "weekly"
  | "monthly"
  | "yearly";

/** True only for actual recurring schedules — "one-time" is NOT recurring. */
export function isRecurringType(
  type: string | null | undefined,
): boolean {
  return (
    type === "daily" ||
    type === "weekly" ||
    type === "monthly" ||
    type === "yearly"
  );
}

/** Human label for any recurring_type value, including "one-time". */
export function getRecurringLabel(
  type: string | null | undefined,
): string {
  switch (type) {
    case "daily":
      return "Daily";
    case "weekly":
      return "Weekly";
    case "monthly":
      return "Monthly";
    case "yearly":
      return "Yearly";
    default:
      return "One-time";
  }
}

// clockLabel shows a 24-hour "HH:mm" as the 12-hour time people read:
// "21:30" → "9:30 PM". Times are stored and sent as HH:mm (or a full
// moment); only what's shown changes. Anything else passes through.
export function clockLabel(hhmm: string): string {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm);
  if (!m) return hhmm;
  const h = Number(m[1]);
  return `${h % 12 || 12}:${m[2]} ${h < 12 ? "AM" : "PM"}`;
}

// CLOCK is the date-fns pattern for the same 12-hour time.
export const CLOCK = "h:mm a";
