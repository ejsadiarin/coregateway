import { useState } from "react";
import { ChevronDown, Plus } from "lucide-react";
import { format, parseISO } from "date-fns";
import { InPesos } from "@/components/budget/in-pesos";
import { cadenceLabel, ended, money, monthlyAmount, type LedgerKind } from "@/lib/ledger";
import type { RuleView } from "@/lib/ledger-filter";
import { cn } from "@/lib/utils";
import type { Category } from "@/types/api";
import { CategoryMark } from "./entry-row";

const whole = (n: number) => money(Math.round(n));

// RecurringList is every subscription, bill or regular income: what they come
// to in a month, then each with when it is next due. Pesos here are at the
// latest rate: a rule's are fixed only when it makes an entry.
export function RecurringList({
  kind,
  rules,
  all,
  filtered,
  loading,
  error,
  categories,
  onOpen,
  onAdd,
}: {
  kind: LedgerKind;
  rules: RuleView[]; // what the search and filters leave, in order
  all: number; // how many there are without them
  filtered: boolean;
  loading: boolean;
  error?: string;
  categories: Map<string, Category>;
  onOpen: (id: string) => void;
  onAdd: () => void;
}) {
  const [showEnded, setShowEnded] = useState(false);
  const active = rules.filter((v) => v.rule.active && !ended(v.rule));
  const paused = rules.filter((v) => !v.rule.active && !ended(v.rule));
  const over = rules.filter((v) => ended(v.rule));
  const monthly = active.reduce((sum, { rule, php }) => sum + (php === undefined ? 0 : monthlyAmount({ ...rule, amount: php })), 0);
  const unpriced = active.filter((v) => v.php === undefined).length;
  const foreign = active.some((v) => v.rule.currency !== "PHP");
  const row = (v: RuleView) => <RuleRow key={v.rule.id} view={v} category={v.rule.categoryId ? categories.get(v.rule.categoryId) : undefined} onOpen={() => onOpen(v.rule.id)} />;

  return (
    <div className="flex flex-col px-2 pb-4 lg:px-0">
      <section aria-label="What they come to" className="flex flex-wrap items-end justify-between gap-3 px-2 pt-2 pb-4">
        <div>
          <p className="font-mono text-3xl font-semibold tracking-tight tabular-nums">
            {foreign && "≈ "}
            {whole(monthly)}
            <span className="text-base font-normal text-muted-foreground"> a month</span>
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {active.length} active · {foreign && "≈ "}
            <span className="font-mono tabular-nums">{whole(monthly * 12)}</span> a year
            {unpriced > 0 && ` · ${unpriced} without a rate left out`}
          </p>
        </div>
        <button type="button" onClick={onAdd} className="inline-flex h-11 items-center gap-1.5 rounded-lg border border-border px-3 text-[13px] font-medium hover:bg-muted md:h-9">
          <Plus className="h-4 w-4" aria-hidden />
          Add recurring
        </button>
      </section>

      {loading && [0, 1, 2].map((i) => <div key={i} className="mx-2 mb-2 h-13 animate-pulse rounded-lg bg-muted/50" />)}
      {error && (
        <p role="alert" className="px-2 py-4 text-sm text-destructive">
          Couldn't load recurring {kind === "expense" ? "expenses" : "incomes"}: {error}
        </p>
      )}
      {!loading && !error && rules.length === 0 && (
        <p className="px-2 py-8 text-center text-sm text-muted-foreground">
          {filtered && all > 0 ? "Nothing matches. Try fewer filters." : `Nothing recurring yet. Add ${kind === "expense" ? "a bill or subscription" : "a regular income"} and its entries make themselves.`}
        </p>
      )}

      {active.length > 0 && <ul className="divide-y divide-border">{active.map(row)}</ul>}
      {paused.length > 0 && (
        <section aria-labelledby="paused-h" className="pt-6">
          <h2 id="paused-h" className="px-2 pb-1 text-sm font-semibold">
            Paused <span className="font-normal text-muted-foreground">{paused.length}</span>
          </h2>
          <ul className="divide-y divide-border">{paused.map(row)}</ul>
        </section>
      )}
      {over.length > 0 && (
        <section aria-label="Ended" className="pt-6">
          <button type="button" aria-expanded={showEnded} onClick={() => setShowEnded(!showEnded)} className="flex min-h-11 items-center gap-1.5 px-2 text-sm font-semibold md:min-h-9">
            Ended <span className="font-normal text-muted-foreground">{over.length}</span>
            <ChevronDown className={cn("h-4 w-4 text-muted-foreground transition-transform", !showEnded && "-rotate-90")} aria-hidden />
          </button>
          {showEnded && <ul className="divide-y divide-border">{over.map(row)}</ul>}
        </section>
      )}
    </div>
  );
}

function RuleRow({ view: { rule, next, php }, category, onOpen }: { view: RuleView; category?: Category; onOpen: () => void }) {
  const over = ended(rule);
  const facts = [
    cadenceLabel(rule.cadence),
    over ? `ended ${format(parseISO(rule.endDate!), "MMM d, yyyy")}` : !rule.active ? "paused" : next && `next ${format(parseISO(next), "MMM d")}`,
    category?.name,
  ].filter(Boolean);
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className={cn(
          "flex min-h-14 w-full items-center gap-3 rounded-lg px-2 py-2 text-left outline-none transition-colors hover:bg-foreground/[0.03] focus-visible:ring-2 focus-visible:ring-ring",
          (over || !rule.active) && "opacity-60",
        )}
      >
        <CategoryMark category={category} />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="truncate text-sm font-medium">{rule.description}</span>
          <span className="truncate text-[11px] text-muted-foreground">{facts.join(" · ")}</span>
        </span>
        <span className="shrink-0 text-right font-mono text-sm tabular-nums">
          {money(rule.amount, rule.currency)}
          <InPesos currency={rule.currency} php={php} approx />
        </span>
      </button>
    </li>
  );
}
