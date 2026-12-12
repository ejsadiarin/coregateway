import { useMemo, useState } from "react";
import { Check, Users } from "lucide-react";
import { cn } from "@/lib/utils";
import { useToast } from "@/components/ui/toast";
import { useSetSharePaid } from "@/hooks/use-ledger";
import { useOutbox } from "@/contexts/outbox-context";
import { withQueuedShares } from "@/lib/outbox-shares";
import { money, shareTotals, type Share } from "@/lib/ledger";

// SharesChecklist is an expense's shares (corefinance#35) as a checklist:
// ticking one marks it paid, which writes its reimbursement income and takes
// it off the owner's cost; unticking asks first, since it deletes that
// income. The entry's popup shows it in full, a Feed card compact. A tick
// goes through the Outbox queue (ADR-0009): it shows at once, offline too,
// and sends after the expense if that is still waiting.
export function SharesChecklist({
  expenseId,
  amount,
  currency,
  shares: served,
  compact = false,
}: {
  expenseId: string;
  amount: number;
  currency: string;
  shares: Share[];
  compact?: boolean;
}) {
  const { showToast } = useToast();
  const setSharePaid = useSetSharePaid();
  const { items } = useOutbox();
  // Ticks still waiting to send show as ticked.
  const shares = useMemo(() => withQueuedShares(served, items, expenseId), [served, items, expenseId]);
  const [unmark, setUnmark] = useState<Share | null>(null);
  const { paidBack, stillOwed, ownerCost } = shareTotals(amount, shares);

  const mark = async (share: Share, paid: boolean) => {
    try {
      await setSharePaid.mutateAsync({ expenseId, shareId: share.id, paid, incomeId: share.incomeId, name: share.name });
      setUnmark(null);
      showToast(
        paid ? `${share.name}'s ${money(share.amount, currency)} is marked paid` : `${share.name}'s share is owed again`,
        "success",
      );
    } catch (e) {
      showToast(`Couldn't change the share: ${(e as Error).message}`, "error");
    }
  };

  return (
    <div
      className={cn(
        "flex flex-col rounded-2xl border border-foreground/10",
        compact ? "gap-1.5 bg-background/40 px-3 py-2" : "gap-3 bg-popover p-3.5",
      )}
    >
      <div className="flex items-center justify-between gap-3">
        <span className={cn("flex items-center gap-2 font-semibold", compact ? "text-xs" : "text-[15px]")}>
          <Users className={cn("text-muted-foreground", compact ? "h-3.5 w-3.5" : "h-4 w-4")} aria-hidden />
          Shares
        </span>
        <span className={cn("font-mono text-muted-foreground", compact ? "text-[11px]" : "text-[13px]")}>
          your cost {money(ownerCost, currency)}
        </span>
      </div>
      <ul className="flex flex-col">
        {shares.map((s) => (
          <li
            key={s.id}
            className={cn("flex items-center gap-3 border-b border-foreground/[0.06] last:border-b-0", compact ? "py-0.5" : "py-2")}
          >
            {/* A 44px target around a smaller box. */}
            <button
              type="button"
              role="checkbox"
              aria-checked={s.paid}
              aria-label={`${s.name}${s.paid ? " has paid" : " owes"} ${money(s.amount, currency)}`}
              disabled={setSharePaid.isPending}
              onClick={() => (s.paid ? setUnmark(s) : void mark(s, true))}
              className="-my-1 -ml-2.5 grid h-11 w-11 shrink-0 place-items-center disabled:opacity-50"
            >
              <span
                className={cn(
                  "grid h-6 w-6 place-items-center rounded-md border transition-colors",
                  s.paid
                    ? "border-emerald-400 bg-emerald-400 text-emerald-950"
                    : "border-foreground/25 text-transparent hover:border-foreground/50",
                )}
              >
                <Check className="h-4 w-4" strokeWidth={3} aria-hidden />
              </span>
            </button>
            <span
              className={cn(
                "min-w-0 flex-1 truncate",
                compact ? "text-sm" : "text-[15px]",
                s.paid && "text-muted-foreground line-through",
              )}
            >
              {s.name}
            </span>
            <span className={cn("font-mono tabular-nums", compact ? "text-[13px]" : "text-[14px]", s.paid && "text-muted-foreground")}>
              {money(s.amount, currency)}
            </span>
          </li>
        ))}
      </ul>
      {compact ? (
        <p className="border-t border-foreground/10 pt-1.5 text-right font-mono text-[11px] text-muted-foreground">
          paid back <span className="text-emerald-600 dark:text-emerald-300">{money(paidBack, currency)}</span> · still owed{" "}
          {money(stillOwed, currency)}
        </p>
      ) : (
        <div className="grid grid-cols-3 gap-2 border-t border-foreground/10 pt-2.5 text-center">
          <div>
            <p className="text-[10px] uppercase tracking-[0.14em] text-muted-foreground">Paid back</p>
            <p className="mt-0.5 font-mono text-sm font-semibold text-emerald-600 dark:text-emerald-300">{money(paidBack, currency)}</p>
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-[0.14em] text-muted-foreground">Still owed</p>
            <p className="mt-0.5 font-mono text-sm font-semibold">{money(stillOwed, currency)}</p>
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-[0.14em] text-muted-foreground">Your cost</p>
            <p className="mt-0.5 font-mono text-sm font-semibold">{money(ownerCost, currency)}</p>
          </div>
        </div>
      )}
      {unmark && (
        <div className="flex flex-col gap-2 rounded-xl border border-destructive/35 bg-destructive/10 p-3">
          <p className="text-sm leading-relaxed">
            Unmark {unmark.name}'s {money(unmark.amount, currency)}? This deletes the reimbursement income it made.
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setUnmark(null)}
              className="min-h-11 rounded-xl border border-foreground/15 text-sm font-medium"
            >
              Keep it
            </button>
            <button
              type="button"
              disabled={setSharePaid.isPending}
              onClick={() => void mark(unmark, false)}
              className="min-h-11 rounded-xl bg-destructive text-sm font-semibold text-white disabled:opacity-50"
            >
              {setSharePaid.isPending ? "Unmarking…" : "Unmark"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
