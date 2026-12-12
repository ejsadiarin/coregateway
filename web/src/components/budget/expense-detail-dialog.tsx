
import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { HoldToConfirm } from "@/components/ui/hold-to-confirm";
import { Check, Edit, Trash2, Calendar, Repeat, Users } from "lucide-react";
import type { Expense, ExpenseShare, CreateExpenseRequest, UpdateExpenseRequest } from "@/types/api";
import { format } from "date-fns";
import { safeFormat } from "@/lib/utils";
import { formatPeso, formatSigned } from "@/lib/format";
import { shareTotals } from "@/lib/ledger";
import { useSetSharePaid } from "@/hooks/use-ledger";
import { useOutbox } from "@/contexts/outbox-context";
import { queuedSharePaid } from "@/lib/outbox-shares";
import { EditExpenseDialog } from "./expense-edit-dialog";

interface ExpenseDetailDialogProps {
  expense: Expense | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onEdit?: (data: CreateExpenseRequest | UpdateExpenseRequest) => void | Promise<void>;
  onDelete?: (id: string) => void;
  showToast?: (message: string, type?: "info" | "warning" | "error" | "success") => void;
  isGuest?: boolean;
}

export function ExpenseDetailDialog({
  expense,
  open,
  onOpenChange,
  onEdit,
  onDelete,
  showToast,
  isGuest = false,
}: ExpenseDetailDialogProps) {
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const setSharePaid = useSetSharePaid();
  const { items } = useOutbox();

  if (!expense) return null;

  // Ticks still waiting in the Outbox queue show as ticked.
  const ticks = queuedSharePaid(items, expense.id);
  const shares = (expense.shares ?? []).map((s) => (ticks.has(s.id) ? { ...s, paid: ticks.get(s.id)! } : s));
  const { paidBack, stillOwed, ownerCost } = shareTotals(Number(expense.amount), shares.map((s) => ({
    id: s.id,
    name: s.name,
    amount: Number(s.amount),
    paid: s.paid,
    incomeId: s.income_id,
  })));
  const toggleShare = async (share: ExpenseShare) => {
    if (isGuest) {
      showToast?.("Guest user is read-only. Create an account to save changes", "warning");
      return;
    }
    if (share.paid && !window.confirm(`Unmark ${share.name}'s share? This deletes the reimbursement income it made.`)) return;
    try {
      await setSharePaid.mutateAsync({ expenseId: expense.id, shareId: share.id, paid: !share.paid, incomeId: share.income_id, name: share.name });
      showToast?.(share.paid ? "Share marked unpaid" : "Share marked paid", "success");
    } catch (e) {
      showToast?.(`Couldn't change the share: ${(e as Error).message}`, "error");
    }
  };

  // A rule entry is one occurrence of a recurring rule; anything else is one-time.
  const isRecurring = Boolean(expense.source_rule_id);

  const handleEditClick = () => {
    if (isGuest && showToast) {
      showToast("Guest user is read-only. Create an account to save changes", "warning");
      return;
    }
    setEditDialogOpen(true);
  };

  const handleGuestDelete = () => {
    showToast?.("Guest user is read-only. Create an account to save changes", "warning");
  };

  // Holding the delete is the confirmation, so there is no second dialog.
  const handleConfirmDelete = () => {
    onDelete?.(expense.id);
    onOpenChange(false);
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-[95vw] sm:max-w-[600px]">
          <DialogHeader>
            <DialogTitle>Expense Details</DialogTitle>
            <DialogDescription>
              View the full details of this expense.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-5 mt-2">
            {/* Priority & Recurring */}
            <div className="flex flex-wrap gap-2">
              <Badge variant="outline" className="text-sm capitalize">
                {expense.priority}
              </Badge>
              <Badge
                variant={isRecurring ? "default" : "outline"}
                className="text-sm"
              >
                {isRecurring && <Repeat className="h-3 w-3 mr-1" />}
                {isRecurring ? "From a recurring rule" : "One-time"}
              </Badge>
            </div>

            {/* Title + Price row */}
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 sm:gap-6">
              <h3 
                className="text-lg font-semibold leading-tight break-words min-w-0 flex-1"
                style={{ wordBreak: "break-word", overflowWrap: "anywhere" }}
              >
                {expense.description}
              </h3>
              <p className="text-2xl font-bold font-mono tabular-nums text-primary shrink-0">
                {formatSigned(expense.amount, "expense", expense.currency)}
              </p>
            </div>

            {/* Shares: who owed what for a bill the owner fronted (#35). */}
            {shares.length > 0 && (
              <div className="rounded-lg border border-border p-3">
                <p className="mb-2 flex items-center gap-2 text-sm font-semibold">
                  <Users className="h-4 w-4 text-muted-foreground" aria-hidden />
                  Fronted for others
                </p>
                <ul className="space-y-1">
                  {shares.map((s) => (
                    <li key={s.id} className="flex items-center gap-2.5 border-b border-border/60 py-1.5 last:border-b-0">
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={s.paid}
                        aria-label={`${s.name}${s.paid ? " is paid" : " owes"}`}
                        disabled={setSharePaid.isPending || isGuest}
                        onClick={() => void toggleShare(s)}
                        className={`grid h-5 w-5 shrink-0 place-items-center rounded border transition-colors disabled:opacity-50 ${
                          s.paid
                            ? "border-[var(--chart-2)] bg-[var(--chart-2)] text-background"
                            : "border-muted-foreground/40 text-transparent hover:border-foreground/60"
                        }`}
                      >
                        <Check className="h-3.5 w-3.5" strokeWidth={3} aria-hidden />
                      </button>
                      <span className={`min-w-0 flex-1 truncate text-sm ${s.paid ? "text-muted-foreground line-through" : ""}`}>{s.name}</span>
                      <span className="font-mono text-sm tabular-nums">{formatPeso(s.amount, expense.currency)}</span>
                      <span className={`w-9 text-right text-xs ${s.paid ? "text-[var(--chart-2)]" : "text-muted-foreground"}`}>
                        {s.paid ? "paid" : "owed"}
                      </span>
                    </li>
                  ))}
                </ul>
                <div className="mt-2 grid grid-cols-3 gap-2 border-t border-border pt-2 text-center">
                  <div>
                    <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Paid back</p>
                    <p className="font-mono text-sm font-semibold text-[var(--chart-2)]">{formatPeso(paidBack, expense.currency)}</p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Still owed</p>
                    <p className="font-mono text-sm font-semibold">{formatPeso(stillOwed, expense.currency)}</p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Your cost</p>
                    <p className="font-mono text-sm font-semibold">{formatPeso(ownerCost, expense.currency)}</p>
                  </div>
                </div>
              </div>
            )}

            {/* Notes */}
            {expense.notes && (
              <div className="rounded-lg bg-muted/50 p-3">
                <p 
                  className="text-sm text-muted-foreground"
                  style={{ wordBreak: "break-word", overflowWrap: "anywhere", whiteSpace: "pre-wrap" }}
                >
                  {expense.notes}
                </p>
              </div>
            )}

            {/* Date */}
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Calendar className="h-4 w-4 shrink-0" />
              <span>
                {safeFormat(expense.expense_date, (d) => format(d, "MMMM dd, yyyy"))}
              </span>
            </div>

            {/* Action Buttons */}
            <div className="flex gap-3 pt-2">
              <Button
                variant="outline"
                onClick={handleEditClick}
                className="flex-1"
              >
                <Edit className="h-4 w-4" />
                Edit
              </Button>
              {isGuest ? (
                <Button
                  variant="outline"
                  onClick={handleGuestDelete}
                  className="flex-1 text-destructive hover:text-destructive hover:bg-destructive/10"
                >
                  <Trash2 className="h-4 w-4" />
                  Delete
                </Button>
              ) : (
                <HoldToConfirm onConfirm={handleConfirmDelete} className="flex-1">
                  <Trash2 className="h-4 w-4" />
                  Hold to delete
                </HoldToConfirm>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <EditExpenseDialog
        expense={expense}
        open={editDialogOpen}
        onOpenChange={setEditDialogOpen}
        onSubmit={async (data) => {
          if (onEdit) {
            await onEdit(data);
          }
          setEditDialogOpen(false);
          onOpenChange(false);
        }}
      />
    </>
  );
}
