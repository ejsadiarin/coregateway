import { notYet, syncRecordOf } from "@/lib/budget-sync";
import { compareRates, type RateSeries } from "@/lib/exchange";
import { entryOf, type Entry, type LedgerKind } from "@/lib/ledger";
import { type OutboxItem, outboxKey } from "@/lib/outbox";
import type { Expense, Income } from "@/types/api";

// Expenses and incomes through the Outbox queue (ADR-0009, corefinance
// ADR-0004): a record is created with the id the web picked, and its Feed
// note (coreban ADR-0005) goes only once corefinance has it. Until then
// the record shows in the budget lists and totals, waiting to send; a
// foreign-currency one counts at a peso estimate from the rates last saved
// on the device, and corefinance sets the rate for its date when it lands.

const NOTES_PATH = "/api/coreban/notes";
export const recordsPath = (kind: LedgerKind) => `/api/budget/${kind === "expense" ? "expenses" : "incomes"}`;

// RecordRequest is the create body the budget sheet builds (entryRequest).
export type RecordRequest = {
  amount: number;
  currency: string;
  time?: string;
  expense_date?: string;
  date?: string;
} & Record<string, unknown>;

// What a waiting record shows that its request doesn't say.
interface RecordShows {
  kind: LedgerKind;
  // When it happened, read in the owner's zone from the sheet's time.
  occurred_at?: string;
  // A foreign-currency record's peso estimate; 0 when the device has no
  // rate for its currency.
  amount_php?: number;
}

const offsetMs = (at: number, zone: string) => {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(at));
  const v = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return Date.UTC(v("year"), v("month") - 1, v("day"), v("hour"), v("minute"), v("second")) - at;
};

// zonedMoment is the UTC moment (RFC 3339) of a wall-clock date and HH:mm
// in zone, as corefinance reads a record's time; the device's own zone
// when zone is unknown here.
export function zonedMoment(date: string, time: string, zone?: string): string {
  const wall = Date.parse(`${date}T${time}:00Z`);
  if (!zone) return new Date(`${date}T${time}:00`).toISOString();
  try {
    // Twice, so a moment next to a daylight-saving change settles.
    const first = wall - offsetMs(wall, zone);
    return new Date(wall - offsetMs(first, zone)).toISOString();
  } catch {
    return new Date(`${date}T${time}:00`).toISOString();
  }
}

// pesoEstimate is amount of currency in pesos at the latest rate in the
// series this device last saved, or undefined without one.
export function pesoEstimate(amount: number, currency: string, series: RateSeries | undefined): number | undefined {
  if (currency === "PHP") return amount;
  if (!series) return undefined;
  return compareRates(series, currency, ["PHP"], amount).rows[0]?.converted;
}

// recordItems are the queued writes of one new expense or income: the
// record, then its tags, then (for a Feed capture, noteId) its own note,
// then the sync that places its note on its date. Each waits for the
// record; a record dated after today leaves its note to a later sync.
export function recordItems({
  account,
  kind,
  id,
  request,
  now,
  seq,
  zone,
  tagIds,
  noteId,
  rates,
  today,
}: {
  account: string;
  kind: LedgerKind;
  id: string;
  request: RecordRequest;
  now: Date;
  seq: () => number;
  zone?: string;
  tagIds: string[];
  noteId?: string;
  rates?: RateSeries;
  today?: string;
}): OutboxItem[] {
  const at = now.toISOString();
  const date = (kind === "expense" ? request.expense_date : request.date) ?? "";
  const occurred_at = request.time ? zonedMoment(date, request.time, zone) : undefined;
  const shows: RecordShows = {
    kind,
    ...(occurred_at && { occurred_at }),
    ...(request.currency !== "PHP" && { amount_php: pesoEstimate(request.amount, request.currency, rates) ?? 0 }),
  };
  const item = (
    over: Pick<OutboxItem, "id" | "kind" | "path" | "body" | "after"> & { shows?: unknown },
  ): OutboxItem => ({
    key: outboxKey(account, over.id),
    account,
    method: "POST",
    made_at: at,
    seq: seq(),
    state: "waiting",
    attempts: 0,
    ...over,
  });
  const items = [
    item({ id, kind: "record", path: recordsPath(kind), body: { ...request, id, edited_at: at }, after: [], shows }),
    ...tagIds.map((tag) =>
      item({
        id: `${id}:tag:${tag}`,
        kind: "record-tag",
        path: `${recordsPath(kind)}/${id}/tags`,
        body: { tag_id: tag },
        after: [id],
      }),
    ),
  ];
  if (noteId) {
    items.push(
      item({
        id: noteId,
        kind: "record-note",
        path: NOTES_PATH,
        body: { id: noteId, link: { kind, id }, posted_at: at },
        after: [id],
      }),
    );
  }
  const shape = kind === "expense" ? { expense_date: date } : { date };
  const sync = syncRecordOf(kind, { id, ...shape, created_at: at, occurred_at } as Expense | Income);
  if (!notYet(sync, today)) {
    items.push(
      item({
        id: `${id}:sync`,
        kind: "record-sync",
        path: `${NOTES_PATH}/sync`,
        body: { timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, records: [sync] },
        after: [noteId ?? id],
      }),
    );
  }
  return items;
}

// waitingEntries are the records of kind in the queue as the budget pages
// show them, each marked waiting to send or couldn't send.
export function waitingEntries(items: OutboxItem[], kind: LedgerKind): Entry[] {
  return items.flatMap((item) => {
    const shows = item.shows as RecordShows | undefined;
    if (item.kind !== "record" || shows?.kind !== kind) return [];
    const body = item.body as RecordRequest;
    const raw = {
      ...body,
      created_at: item.made_at,
      updated_at: item.made_at,
      occurred_at: shows.occurred_at ?? null,
    } as unknown as Expense | Income;
    const entry = entryOf(kind, raw);
    const estimated = shows.amount_php !== undefined;
    return [
      {
        ...entry,
        ...(estimated && { amountPHP: shows.amount_php, estimated: true }),
        queued: { state: item.state, key: item.key, ...(item.reason && { reason: item.reason }) },
      },
    ];
  });
}

// withWaiting adds waiting entries to corefinance's until it lists them.
export function withWaiting(entries: Entry[], waiting: Entry[]): Entry[] {
  if (waiting.length === 0) return entries;
  const have = new Set(entries.map((e) => e.id));
  const extra = waiting.filter((e) => !have.has(e.id));
  return extra.length === 0 ? entries : [...entries, ...extra];
}
