import { ownRecordFields } from "./own-rate";
import { notYet, syncRecordOf } from "@/lib/budget-sync";
import { pesoRate, type RateSeries } from "@/lib/exchange";
import { entryOf, type Entry, type LedgerKind } from "@/lib/ledger";
import { type OutboxItem, outboxKey } from "@/lib/outbox";
import type { Expense, Income } from "@/types/api";
import type { Note } from "@/types/feed";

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

// What a waiting record (and each of its parts) shows that its request
// doesn't say.
interface RecordShows {
  kind: LedgerKind;
  // The record's id, on its parts too.
  record_id?: string;
  // The id of the Feed note a capture queued, kept on its parts so the
  // note keeps it after the note's own item has gone (coregateway#102).
  note_id?: string;
  // The record as corefinance will hold it, for its note in the Feed
  // while it waits (coregateway#102).
  record?: Expense | Income;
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

// pesoEstimate is amount of currency in pesos at the rate of date, as
// corefinance will pick it, in the series this device last saved; at the
// latest without a date, or for one before the series. Undefined without a rate.
export function pesoEstimate(amount: number, currency: string, series: RateSeries | undefined, date?: string): number | undefined {
  if (currency === "PHP") return amount;
  const rate = pesoRate(currency, series, date) ?? pesoRate(currency, series);
  return rate === undefined ? undefined : amount * rate;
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
  const own = ownRecordFields(request.amount, date, request.own_conversion);
  // With the owner's own pesos there is nothing to estimate.
  const amount_php = request.currency !== "PHP" && !own.own_rate ? (pesoEstimate(request.amount, request.currency, rates, date) ?? 0) : undefined;
  const record = {
    ...request,
    id,
    created_at: at,
    updated_at: at,
    occurred_at: occurred_at ?? null,
    ...(amount_php !== undefined && { amount_php }),
    ...own,
  } as unknown as Expense | Income;
  const shows: RecordShows = {
    kind,
    record_id: id,
    ...(noteId && { note_id: noteId }),
    record,
    ...(occurred_at && { occurred_at }),
    ...(amount_php !== undefined && { amount_php }),
  };
  const partShows: RecordShows = { kind, record_id: id, ...(noteId && { note_id: noteId }), record };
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
        // A tag made in this queue goes first.
        after: [id, tag],
        shows: partShows,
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
        shows: partShows,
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
        shows: partShows,
      }),
    );
  }
  return items;
}

// latestEdit is the newest waiting edit queued for record id, which
// sends after its create (coregateway#96).
export function latestEdit(items: OutboxItem[], kind: LedgerKind, id: string): OutboxItem | undefined {
  return items
    .filter(
      (i) =>
        i.kind === "record-edit" &&
        i.state === "waiting" &&
        (i.shows as RecordShows | undefined)?.kind === kind &&
        (i.shows as RecordShows | undefined)?.record?.id === id,
    )
    .sort((a, b) => (a.made_at < b.made_at ? 1 : a.made_at > b.made_at ? -1 : b.seq - a.seq))[0];
}

// waitingEntries are the records of kind in the queue as the budget pages
// show them, each marked waiting to send or couldn't send. A record edited
// while it waits shows its latest waiting edit, which sends after it
// (coregateway#96).
export function waitingEntries(items: OutboxItem[], kind: LedgerKind): Entry[] {
  return items.flatMap((item) => {
    const shows = item.shows as RecordShows | undefined;
    if (item.kind !== "record" || shows?.kind !== kind) return [];
    const body = item.body as RecordRequest;
    const edit = latestEdit(items, kind, body.id as string);
    const shown = (edit?.shows as RecordShows | undefined)?.record;
    const raw =
      shown ??
      ({
        ...body,
        created_at: item.made_at,
        updated_at: item.made_at,
        occurred_at: shows.occurred_at ?? null,
        ...ownRecordFields(body.amount, body.expense_date ?? body.date ?? "", body.own_conversion),
      } as unknown as Expense | Income);
    const entry = entryOf(kind, raw);
    const estimated = !shown && shows.amount_php !== undefined;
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

// waitingRecordNotes are the Feed notes of records still in the queue
// (coregateway#102): each built from its queued record, where its sync
// will place it, under the id of the note a Feed capture posts (or one of
// its own), until the Feed has the record's note. A record keeps its
// note here until the last of its parts has gone, so it never blinks out.
// item is what the note's Retry and Discard act on: the record while it
// is queued, else the part still waiting. A record with neither a note
// nor a sync queued (dated after today) has no note yet.
export function waitingRecordNotes(items: OutboxItem[], served: Note[]): { note: Note; item: OutboxItem }[] {
  const have = new Set(served.map((n) => n.id));
  const linked = new Set(
    served.flatMap((n) => (n.link && (n.link.kind === "expense" || n.link.kind === "income") ? [n.link.record_id] : [])),
  );
  const groups = new Map<string, OutboxItem[]>();
  for (const i of items) {
    const shows = i.shows as RecordShows | undefined;
    if (!i.kind.startsWith("record") || !shows?.record_id || !shows.record) continue;
    groups.set(shows.record_id, [...(groups.get(shows.record_id) ?? []), i]);
  }
  const out: { note: Note; item: OutboxItem }[] = [];
  for (const [recordId, group] of groups) {
    const noteItem = group.find((i) => i.kind === "record-note");
    const syncItem = group.find((i) => i.kind === "record-sync");
    if (!noteItem && !syncItem) continue;
    const shows = group[0].shows as RecordShows;
    // The note shows the record as the budget pages do: with its latest
    // waiting edit.
    const record = (latestEdit(items, shows.kind, recordId)?.shows as RecordShows | undefined)?.record ?? shows.record;
    const id = noteItem?.id ?? shows.note_id ?? `queued-note:${recordId}`;
    if (have.has(id) || linked.has(recordId)) continue;
    const placed = (syncItem?.body as { records?: { posted_at: string }[] } | undefined)?.records?.[0]?.posted_at;
    const posted_at = new Date(placed ?? (noteItem?.body as { posted_at: string }).posted_at).toISOString();
    const item =
      group.find((i) => i.kind === "record") ?? group.find((i) => i.state === "refused") ?? noteItem ?? syncItem!;
    out.push({
      item,
      note: {
        id,
        text: "",
        link: { kind: shows.kind, deleted: false, record_id: recordId, [shows.kind]: record } as Note["link"],
        archived_at: null,
        posted_at,
        // A capture's note id is kept on its parts, so it is still a Feed
        // note after the note itself has sent.
        origin: noteItem || shows.note_id ? "feed" : "budget",
        reply_to: null,
        created_at: group[0].made_at,
        updated_at: group[0].made_at,
      },
    });
  }
  return out;
}
