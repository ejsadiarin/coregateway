import { outboxKey, ordered, type OutboxItem } from "@/lib/outbox";
import { shareTotals, type Entry, type Share } from "@/lib/ledger";
import { newId } from "@/lib/new-id";

// Ticking a share paid, or unticking it, through the Outbox queue
// (ADR-0009), so it works offline like any other write. corefinance's PUT
// is idempotent: marking a paid share paid again, or an unpaid one unpaid,
// changes nothing, so a resend is safe and no id is needed beyond the
// share's own (which the web picked when the share was made).

// SharePaidShows is what a queued tick shows while it waits.
export interface SharePaidShows {
  expense_id: string;
  share_id: string;
  paid: boolean;
  // The reimbursement income an untick deletes, for its Feed note.
  income_id?: string;
  name?: string;
}

// sharePaidItem marks one share of an expense paid (dated date, the day
// the money arrived, in the owner's zone) or unpaid. It waits for the
// expense's create while that is still in the queue.
export function sharePaidItem({
  account,
  expenseId,
  shareId,
  paid,
  date,
  incomeId,
  name,
  now,
  seq,
}: {
  account: string;
  expenseId: string;
  shareId: string;
  paid: boolean;
  date?: string;
  incomeId?: string;
  name?: string;
  now: Date;
  seq: number;
}): OutboxItem {
  // Each tick is its own write, sent in order: ticking, then unticking,
  // offline sends both, and the last one is what corefinance keeps.
  const write = `${expenseId}:share:${shareId}:${paid ? "paid" : "unpaid"}:${seq}:${newId()}`;
  const shows: SharePaidShows = {
    expense_id: expenseId,
    share_id: shareId,
    paid,
    ...(incomeId && { income_id: incomeId }),
    ...(name && { name }),
  };
  return {
    key: outboxKey(account, write),
    id: write,
    account,
    kind: "record-share-paid",
    method: "PUT",
    path: `/api/budget/expenses/${expenseId}/shares/${shareId}/paid`,
    body: { paid, ...(paid && date && { date }) },
    shows,
    after: [expenseId],
    made_at: now.toISOString(),
    seq,
    state: "waiting",
    attempts: 0,
  };
}

// queuedSharePaid maps each share of expenseId with a tick still waiting
// to what its latest tick says. A refused tick shows nothing: the share is
// as corefinance has it, and the queue lists the refusal.
export function queuedSharePaid(items: OutboxItem[], expenseId: string): Map<string, boolean> {
  const out = new Map<string, boolean>();
  for (const i of ordered(items)) {
    if (i.kind !== "record-share-paid" || i.state !== "waiting") continue;
    const shows = i.shows as SharePaidShows | undefined;
    if (shows?.expense_id === expenseId) out.set(shows.share_id, shows.paid);
  }
  return out;
}

// withQueuedShares is an expense's shares as the owner last ticked them,
// the ticks still waiting to send included.
export function withQueuedShares(shares: Share[], items: OutboxItem[], expenseId: string): Share[] {
  const ticks = queuedSharePaid(items, expenseId);
  if (!shares.some((s) => ticks.has(s.id) && ticks.get(s.id) !== s.paid)) return shares;
  return shares.map((s) => (ticks.has(s.id) && ticks.get(s.id) !== s.paid ? { ...s, paid: ticks.get(s.id)! } : s));
}

// withQueuedEntryShares applies waiting ticks to a list's expenses, their
// totals too.
export function withQueuedEntryShares(entries: Entry[], items: OutboxItem[]): Entry[] {
  if (!items.some((i) => i.kind === "record-share-paid" && i.state === "waiting")) return entries;
  return entries.map((e) => {
    if (!e.shares?.length) return e;
    const shares = withQueuedShares(e.shares, items, e.id);
    return shares === e.shares ? e : { ...e, shares, ...shareTotals(e.amount, shares) };
  });
}

const shareOf = (i: OutboxItem) => (i.kind === "record-share-paid" ? (i.shows as SharePaidShows | undefined) : undefined);

// cancelledTick is the waiting tick a new one cancels out: ticking a share
// paid and then unpaid (or the other way) before either sends leaves
// corefinance as it was, so the waiting one is discarded and nothing is
// sent, and no reimbursement is made only to be deleted. Undefined when
// nothing waits for the share, or what waits already says paid.
export function cancelledTick(items: OutboxItem[], expenseId: string, shareId: string, paid: boolean): OutboxItem | undefined {
  const waiting = ordered(items).filter((i) => {
    const s = shareOf(i);
    return i.state === "waiting" && s?.expense_id === expenseId && s.share_id === shareId;
  });
  const last = waiting[waiting.length - 1];
  return last && shareOf(last)!.paid !== paid ? last : undefined;
}

// madeIncomeId is the reimbursement a tick paid made, from corefinance's
// answer: the expense with its shares.
export function madeIncomeId(item: OutboxItem, answer: unknown): string | undefined {
  const s = shareOf(item);
  if (!s?.paid) return undefined;
  const shares = (answer as { shares?: { id: string; income_id?: string | null }[] } | null)?.shares;
  return shares?.find((x) => x.id === s.share_id)?.income_id || undefined;
}

// withIncomeId gives the unticks waiting for a share the reimbursement its
// tick paid just made, so each can take that income's Feed note with it.
// It lists only the items it changed.
export function withIncomeId(items: OutboxItem[], sent: OutboxItem, incomeId: string): OutboxItem[] {
  const s = shareOf(sent);
  if (!s) return [];
  return items.flatMap((i) => {
    const w = shareOf(i);
    if (!w || i.key === sent.key || w.paid || w.expense_id !== s.expense_id || w.share_id !== s.share_id) return [];
    if (w.income_id === incomeId) return [];
    return [{ ...i, shows: { ...w, income_id: incomeId } }];
  });
}

// untickPending tells whether a share's tick paid is already being taken
// back by an untick still waiting: its reimbursement is about to go, so
// it gets no Feed note.
export function untickPending(items: OutboxItem[], sent: OutboxItem): boolean {
  const s = shareOf(sent);
  return !!s?.paid && items.some((i) => {
    const w = shareOf(i);
    return i.key !== sent.key && i.state === "waiting" && !!w && !w.paid && w.expense_id === s.expense_id && w.share_id === s.share_id;
  });
}

// undoOfSharePaid takes back a tick that landed after it was discarded
// (cancelled by the opposite tick, or Discard, while it was on its way):
// the opposite tick, so the share ends as the owner left it.
export function undoOfSharePaid(item: OutboxItem, answer: unknown, now: Date, seq: number): OutboxItem | undefined {
  const s = shareOf(item);
  if (!s) return undefined;
  const incomeId = madeIncomeId(item, answer);
  return sharePaidItem({
    account: item.account,
    expenseId: s.expense_id,
    shareId: s.share_id,
    paid: !s.paid,
    // Paying a share back again takes no date: it sends now, and
    // corefinance dates it today in the owner's zone.
    incomeId,
    name: s.name,
    now,
    seq,
  });
}
