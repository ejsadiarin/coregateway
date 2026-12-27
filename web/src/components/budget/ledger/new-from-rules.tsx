import { useMemo, useState, type ReactNode } from "react";
import { ChevronDown, Repeat } from "lucide-react";
import { useToggleSkip } from "@/hooks/use-ledger";
import { useRuleReview } from "@/hooks/use-rule-review";
import { cadenceLabel, type Entry, type LedgerKind, type Rule } from "@/lib/ledger";
import { groupNewByRule } from "@/lib/rule-review";
import { cn } from "@/lib/utils";

// NewFromRules is the top of a ledger: the rule entries written since the
// owner last marked them reviewed on this device, grouped by rule (#13).
// One line until opened; then each row opens the entry as anywhere else, and
// skips or brings it back in one tap. Hidden while there is nothing new.
export function NewFromRules({
  kind,
  entries,
  rules,
  row,
}: {
  kind: LedgerKind;
  entries: Entry[];
  rules: Rule[];
  // row draws an entry as the rest of the ledger does.
  row: (e: Entry) => ReactNode;
}) {
  const { ids, markReviewed } = useRuleReview(kind);
  const groups = useMemo(() => groupNewByRule(ids, entries, rules), [ids, entries, rules]);
  const skip = useToggleSkip();
  const [open, setOpen] = useState(false);
  if (groups.length === 0) return null;
  const count = groups.reduce((n, g) => n + g.entries.length, 0);

  return (
    <section aria-labelledby="new-from-rules-h" className="flex flex-col gap-2 border-b border-border">
      <div className="flex items-center justify-between gap-3 px-4 lg:px-2">
        <h2 id="new-from-rules-h" className="min-w-0 text-sm font-medium">
          <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex min-h-11 items-center gap-1.5 text-left">
            New from your rules <span className="font-normal text-muted-foreground">· {count}</span>
            <ChevronDown className={cn("h-3.5 w-3.5 text-muted-foreground transition-transform", !open && "-rotate-90")} aria-hidden />
          </button>
        </h2>
        <button type="button" onClick={markReviewed} className="min-h-11 shrink-0 rounded-lg px-2 text-xs font-medium text-muted-foreground hover:text-foreground md:min-h-9">
          Mark reviewed
        </button>
      </div>
      {open && groups.map((g) => (
        <div key={g.ruleId} className="flex flex-col gap-1 px-2 pb-2 lg:px-0">
          <p className="flex items-center gap-1.5 px-2 text-xs text-muted-foreground">
            <Repeat className="h-3.5 w-3.5" aria-hidden />
            {g.rule ? `${cadenceLabel(g.rule.cadence)} · ${g.rule.description}` : "A rule since removed"}
          </p>
          <ul className="divide-y divide-border/60">
            {g.entries.map((e) => (
              <li key={e.id} className="flex items-center">
                <div className="min-w-0 flex-1">{row(e)}</div>
                <button
                  type="button"
                  disabled={skip.pending}
                  onClick={() => skip.toggle(e)}
                  className="mr-1 min-h-11 md:min-h-[34px] shrink-0 rounded-full border border-foreground/15 px-3 text-xs font-medium disabled:opacity-50"
                >
                  {e.status === "skipped" ? "Undo skip" : "Skip"}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
