import type { Entry, LedgerKind } from "@/lib/ledger";
import type { OutboxItem } from "@/lib/outbox";
import { waitingEntries } from "@/lib/outbox-records";

// What records still waiting to send add to a budget figure
// (coregateway#103): a declined record never counts, a waiting one counts
// at its own amount, or a foreign one at the device's last estimate.
export interface WaitingTotals {
  income: number;
  expense: number;
  // net is income less expense, in pesos.
  net: number;
  count: number;
}

const pesos = (e: Entry) => (e.currency === "PHP" ? e.amount : (e.amountPHP ?? 0));

export function waitingTotals(
  items: OutboxItem[],
  { from, to, kind }: { from?: string; to?: string; kind?: LedgerKind } = {},
): WaitingTotals {
  const kinds: LedgerKind[] = kind ? [kind] : ["expense", "income"];
  const total: WaitingTotals = { income: 0, expense: 0, net: 0, count: 0 };
  for (const k of kinds) {
    for (const e of waitingEntries(items, k)) {
      if (e.queued?.state !== "waiting") continue;
      if (from && e.date < from) continue;
      if (to && e.date > to) continue;
      total[k] += pesos(e);
      total.count++;
    }
  }
  total.net = total.income - total.expense;
  return total;
}
