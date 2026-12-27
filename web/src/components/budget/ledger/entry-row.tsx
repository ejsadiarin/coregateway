import { AlertTriangle, Clock, Repeat } from "lucide-react";
import { format, parseISO } from "date-fns";
import { InPesos } from "@/components/budget/in-pesos";
import { clockLabel } from "@/lib/format";
import { clockOf, signed, type Entry, type Rule } from "@/lib/ledger";
import { cn } from "@/lib/utils";
import type { Category, Tag } from "@/types/api";
import { categoryIcon, hueClasses } from "./chips";

const inkOf = (category?: Category) => hueClasses(category).chip.split(" ").find((c) => c.startsWith("text-"));

// CategoryMark is a category's icon in its colour, with no box: on a list
// read by skimming, colour is for finding a category, not for filling a row.
export function CategoryMark({ category, className }: { category?: Category; className?: string }) {
  const Icon = categoryIcon(category);
  return <Icon className={cn("size-4 shrink-0", inkOf(category), className)} aria-hidden />;
}

export interface EntryRowProps {
  entry: Entry;
  category?: Category;
  tags: Tag[];
  rule?: Rule;
  onOpen: () => void;
  // dated says the day in the row, for a list that isn't grouped by day.
  dated?: boolean;
}

// EntryRow is one expense or income in a list: its name and amount, then one
// quiet line of what it is. Everything else is a tap away.
export function EntryRow({ entry, category, tags, rule, onOpen, dated }: EntryRowProps) {
  const skipped = entry.status === "skipped";
  const clock = clockOf(entry.occurredAt);
  const facts = [
    dated && (
      <time key="date" dateTime={entry.date} className="shrink-0">
        {format(parseISO(entry.date), "MMM d, yyyy")}
      </time>
    ),
    skipped && (
      <span key="skipped" className="shrink-0 text-foreground/80">
        Skipped
      </span>
    ),
    category && (
      <span key="category" className="shrink-0">
        {category.name}
      </span>
    ),
    clock && (
      <time key="time" dateTime={entry.occurredAt} className="shrink-0 tabular-nums">
        {clockLabel(clock)}
      </time>
    ),
    tags.length > 0 && (
      <span key="tags" className="truncate">
        {tags.map((t) => `#${t.name}`).join(" ")}
      </span>
    ),
  ].filter(Boolean);
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn(
        "flex min-h-13 w-full items-center gap-3 rounded-lg px-2 py-2 text-left outline-none transition-colors hover:bg-foreground/[0.03] focus-visible:ring-2 focus-visible:ring-ring",
        skipped && "opacity-55",
      )}
    >
      <CategoryMark category={category} />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="truncate text-sm font-medium text-foreground">{entry.description || "(no description)"}</span>
          {entry.ruleId && <Repeat role="img" aria-label={rule ? `Recurring: ${rule.description}` : "Recurring"} className="size-3 shrink-0 text-muted-foreground" />}
          {entry.notes && <span className="hidden min-w-0 truncate text-xs text-muted-foreground md:inline">{entry.notes}</span>}
        </span>
        {facts.length > 0 && (
          <span className="flex min-w-0 items-center gap-1.5 text-[11px] text-muted-foreground">
            {facts.map((fact, i) => (
              <span key={i} className={cn("flex items-center gap-1.5", i === facts.length - 1 ? "min-w-0" : "shrink-0")}>
                {i > 0 && <span aria-hidden>·</span>}
                {fact}
              </span>
            ))}
          </span>
        )}
      </span>
      {entry.queued?.state === "refused" ? (
        <AlertTriangle role="img" aria-label="Couldn't send" className="h-4 w-4 shrink-0 text-destructive" />
      ) : (
        entry.queued && <Clock role="img" aria-label="Waiting to send" className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
      )}
      <span className={cn("shrink-0 text-right font-mono text-sm tabular-nums text-foreground", skipped && "line-through")}>
        {signed(entry.kind, entry.amount, entry.currency)}
        <InPesos currency={entry.currency} php={entry.amountPHP} approx={entry.estimated} />
      </span>
    </button>
  );
}
