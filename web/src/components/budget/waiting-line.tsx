import { useOutbox } from "@/contexts/outbox-context";
import { formatPeso } from "@/lib/format";
import type { LedgerKind } from "@/lib/ledger";
import { waitingTotals } from "@/lib/waiting-totals";
import { cn } from "@/lib/utils";

// WaitingLine says what records still in the Outbox queue add to the
// server's figure beside it (coregateway#103). Refused records never count.
export function WaitingLine({
  from,
  to,
  kind,
  className,
}: {
  from?: string;
  to?: string;
  kind?: LedgerKind;
  className?: string;
}) {
  const { items, enabled } = useOutbox();
  if (!enabled) return null;
  const waiting = waitingTotals(items, { from, to, kind });
  if (waiting.count === 0) return null;
  const sign = waiting.net < 0 ? "\u2212" : "+";
  return (
    <p className={cn("font-mono text-[11px] tabular-nums text-muted-foreground", className)}>
      {sign}
      {formatPeso(Math.abs(waiting.net))} waiting to send
    </p>
  );
}
