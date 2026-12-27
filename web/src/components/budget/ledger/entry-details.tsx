import { cn } from "@/lib/utils";
import { clockLabel } from "@/lib/format";
import { format, parseISO } from "date-fns";
import { ChevronRight, Repeat } from "lucide-react";
import { BottomSheet, SheetColumns } from "./bottom-sheet";
import { useSheetClose } from "./use-sheet-close";
import { SharesChecklist } from "./shares-checklist";
import { CategoryBadge, CategoryChip, NeedChip, StatusChip, TagChip } from "./chips";
import { useToast } from "@/components/ui/toast";
import { useDeleteWithUndo, useToggleSkip } from "@/hooks/use-ledger";
import { cadenceLabel, clockOf, signed, today, type Entry, type Rule } from "@/lib/ledger";
import { conversionLabel } from "@/lib/conversion";
import { formatPeso } from "@/lib/format";
import { useOutbox } from "@/contexts/outbox-context";
import type { Category, Tag } from "@/types/api";

// EntryDetails is what a tap on a row opens: the whole entry, and Edit and
// Delete. A rule entry can also be skipped for its date alone.
export function EntryDetails({
  entry,
  category,
  tags,
  rule,
  onClose,
  onEdit,
  onOpenRule,
}: {
  entry: Entry;
  category?: Category;
  tags: Tag[];
  rule?: Rule;
  onClose: () => void;
  onEdit: () => void;
  onOpenRule: (r: Rule) => void;
}) {
  const sheet = useSheetClose(onClose);
  const remove = useDeleteWithUndo(entry.kind);
  const { showToast } = useToast();

  const outbox = useOutbox();
  const queued = entry.queued;

  const skip = useToggleSkip();
  const skipped = entry.status === "skipped";
  const conversion = conversionLabel(entry);
  const toggleSkip = async () => {
    if (!(await skip.toggle(entry))) return;
    const now: Entry = { ...entry, status: skipped ? (entry.date > today() ? "pending" : "posted") : "skipped" };
    showToast(skipped ? "It counts again" : "Skipped this date", "success", { label: "Undo", onClick: () => void skip.toggle(now) });
  };

  const shares = entry.kind === "expense" ? (entry.shares ?? []) : [];

  // The sheet goes first, as itself; then the entry.
  const del = () => {
    onClose();
    remove(entry);
  };

  return (
    <BottomSheet open={sheet.open} onOpenChange={(o) => !o && onClose()} title={entry.description} wide="desktop" className="lg:w-[min(760px,calc(100vw-4rem))]">
      <div className="flex items-center gap-3 sm:pr-10">
        <CategoryBadge category={category} className="h-12 w-12 rounded-2xl" />
        <div className="flex min-w-0 flex-1 flex-col">
          <h2 className="line-clamp-2 text-xl font-semibold text-balance">{entry.description}</h2>
          <p className="text-sm text-muted-foreground">
            {format(parseISO(entry.date), "EEEE, MMM d, yyyy")}
            {clockOf(entry.occurredAt) && ` · ${clockLabel(clockOf(entry.occurredAt) ?? "")}`}
          </p>
        </div>
        <span className="font-mono text-xl">{signed(entry.kind, entry.amount, entry.currency)}</span>
      </div>

      <SheetColumns
        left={
          <>
            {entry.estimated && (
              <p
                data-testid="estimate"
                className="rounded-2xl bg-background px-3.5 py-2.5 font-mono text-sm tabular-nums text-muted-foreground"
              >
                {entry.amountPHP
                  ? `≈ ${formatPeso(entry.amountPHP)} · rate set when sent`
                  : "No saved rate for this currency · rate set when sent"}
              </p>
            )}

            {conversion && (
              <p
                data-testid="conversion"
                className="rounded-2xl bg-background px-3.5 py-2.5 font-mono text-sm tabular-nums text-muted-foreground"
              >
                {conversion}
              </p>
            )}

            <div className="flex flex-wrap gap-1.5">
              <CategoryChip category={category} />
              {entry.priority === "need" && <NeedChip />}
              {entry.priority === "savings" && <span className="inline-flex h-[18px] items-center rounded-full bg-blue-400/15 px-2 text-[11px] font-medium text-blue-300">Savings</span>}
              {tags.map((t) => (
                <TagChip key={t.id} tag={t} />
              ))}
              {entry.status === "skipped" && <StatusChip status="skipped" />}
              {entry.status === "pending" && entry.date > today() && <StatusChip status="pending" />}
            </div>

            {entry.notes && <p className="rounded-2xl bg-background px-3.5 py-3 text-[15px] leading-relaxed text-foreground/90">{entry.notes}</p>}

          </>
        }
        right={
          <>
            {shares.length > 0 && (
              <SharesChecklist expenseId={entry.id} amount={entry.amount} currency={entry.currency} shares={shares} />
            )}

            {rule && (
              <button
                type="button"
                onClick={() => onOpenRule(rule)}
                className="flex min-h-[52px] items-center gap-3 rounded-2xl border border-primary/30 py-2 bg-primary/[0.07] px-3.5 text-left"
              >
                <Repeat className="h-4 w-4 text-[#f4a084]" aria-hidden />
                <span className="flex-1 text-[15px]">
                  Made by the rule <b className="font-semibold">{rule.description}</b>
                  <span className="text-muted-foreground"> · {cadenceLabel(rule.cadence)}</span>
                </span>
                <ChevronRight className="h-4 w-4 text-muted-foreground" aria-hidden />
              </button>
            )}

            {entry.ruleId && (
              <div className="flex flex-col gap-2.5 rounded-2xl border border-primary/25 bg-primary/[0.06] p-3.5">
                <p className="text-sm leading-relaxed">
                  {skipped
                    ? "Skipped: it stays in your history, crossed out, and doesn't count."
                    : "Not paying this one? Skip just this date. It stays in your history, crossed out, and stops counting. The rule carries on."}
                </p>
                <button
                  type="button"
                  disabled={skip.pending}
                  onClick={toggleSkip}
                  className="min-h-11 rounded-xl border border-primary/40 bg-primary/10 text-[15px] font-semibold text-[#f4a084] disabled:opacity-50"
                >
                  {skipped ? "Undo skip" : "Skip this date"}
                </button>
              </div>
            )}

            {queued ? (
              // A queued record is edited in the queue under the same id, so its
              // tags and note keep waiting behind it; a refused one can also be
              // sent again or dropped (coregateway#105).
              <div
                role={queued.state === "refused" ? "alert" : "status"}
                className={cn(
                  "flex flex-col gap-2.5 rounded-2xl border p-3.5",
                  queued.state === "refused" ? "border-destructive/40 bg-destructive/10" : "border-foreground/10 bg-background",
                )}
              >
                <p className="text-sm leading-relaxed">
                  {queued.state === "refused"
                    ? `Couldn't send: ${queued.reason}`
                    : "Waiting to send. It reaches your budget, and its note the Feed, once there is a connection."}
                </p>
                <button
                  type="button"
                  onClick={onEdit}
                  className="min-h-11 rounded-xl bg-foreground text-sm font-semibold text-background"
                >
                  Edit
                </button>
                {queued.state === "refused" && (
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        void outbox.retry(queued.key);
                        sheet.close();
                      }}
                      className="min-h-11 rounded-xl border border-foreground/15 text-sm font-medium"
                    >
                      Retry
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void outbox.discard(queued.key);
                        sheet.close();
                      }}
                      className="min-h-11 rounded-xl border border-destructive/40 text-sm font-medium text-[#f2777b]"
                    >
                      Discard
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={onEdit} className="min-h-12 rounded-2xl bg-foreground text-[15px] font-semibold text-background">
                  Edit
                </button>
                <button type="button" onClick={del} className="min-h-12 rounded-2xl border border-destructive/40 text-[15px] font-medium text-[#f2777b]">
                  Delete
                </button>
              </div>
            )}
          </>
        }
      />
    </BottomSheet>
  );
}
