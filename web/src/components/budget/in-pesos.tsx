import { money } from "@/lib/ledger";
import { cn } from "@/lib/utils";

// InPesos is the small line under an amount in another currency: what it is
// in pesos. A saved record's is fixed at the rate of its date; approx marks
// one at today's rate, which can still move. Nothing for pesos, or without a
// rate.
export function InPesos({ currency, php, approx, className }: { currency?: string; php?: number | string | null; approx?: boolean; className?: string }) {
  const amount = Number(php);
  if (!currency || currency === "PHP" || !Number.isFinite(amount) || amount <= 0) return null;
  return (
    <span className={cn("block text-right font-mono text-[11px] font-normal tabular-nums text-muted-foreground", className)}>
      {approx && "≈ "}
      {money(Math.round(amount * 100) / 100)}
    </span>
  );
}
