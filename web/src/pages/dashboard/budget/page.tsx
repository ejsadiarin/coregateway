import { InPesos } from "@/components/budget/in-pesos";
import { useWeekStart } from '@/lib/week-start';
import { AnimatePresence, motion } from "motion/react";
import { EnterItem } from "@/components/ui/enter-item";
import { SectionReveal } from "@/components/budget/section-reveal";
import { useState, useEffect, useId, useMemo, type ReactNode } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { IncomeForm } from "@/components/budget/income-form";
import { EntrySheet } from "@/components/budget/ledger/entry-sheet";
import {
  MoneyOnHandCard,
  BudgetPeriodSelector,
  PeriodBudgetCard,
  WhereItWentCard,
  ComingUpCard,
  CashFlowCard,
  SpendingCalendarCard,
} from "@/components/budget";
import {
  usePeriodBudget,
  useExpenses,
  useIncomes,
  useUpdateIncome,
  useDeleteIncome,
  useUpdateExpense,
  useDeleteExpense,
  useTags,
} from "@/hooks/use-budget";
import { tagsOf, useEntryTags, useKindCategories } from "@/hooks/use-ledger";
import { CategoryChip, PriorityChip, TagChip } from "@/components/budget/ledger/chips";
import {
  budgetDateFrom,
  budgetPeriodBounds,
  budgetPeriodFrom,
  todayISODate,
} from "@/lib/budget-period";
import { GuestBlockedError } from "@/hooks/use-budget";
import { useOutlook } from "@/hooks/use-outlook";
import { Button } from "@/components/ui/button";
import { ArrowDownLeft, ArrowRight, ArrowUpRight, Banknote, ChartNoAxesColumn, Plus, ReceiptText, Target } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Link } from "react-router-dom";
import { formatDistanceToNow } from "date-fns";
import { cn, safeFormat } from "@/lib/utils";
import { formatPeso, formatSigned } from "@/lib/format";
import { MoneyPlan } from "@/components/budget/money-plan";
import { Actions } from "@/components/budget/money-tiles";
import { NudgeBanner } from "@/components/budget/nudge-banner";
import { SheetsCloseOnBack } from "@/components/budget/ledger/use-sheet-close";
import { PhoneMoney } from "@/components/budget/phone-money";
import { useIsPhone } from "@/hooks/use-is-phone";
import { useAuth } from "@/contexts/auth-context";
import { useToast } from "@/components/ui/toast";
import { ExpenseDetailDialog } from "@/components/budget/expense-detail-dialog";
import type { BudgetPeriod, Expense, Income, UpdateIncomeRequest, CreateExpenseRequest, UpdateExpenseRequest } from "@/types/api";

const READ_ONLY = "Guest user is read-only. Create an account to save changes";
// A card that shares its row with another.
const CARD = "min-w-0 rounded-xl shadow-none";

// A phone has one figure, a chart and the list (coregateway#241); a wider
// screen the cards.
// Either has the Plan beside it (coregateway#242).
export default function BudgetPage() {
  const phone = useIsPhone();
  const [params, setParams] = useSearchParams();
  const plan = params.get("view") === "plan";
  const { isGuest } = useAuth();
  const tabs = <ViewTabs plan={plan} onChange={(p) => setParams(p ? { view: "plan" } : {}, { replace: true })} />;
  if (!phone && !plan) return <BudgetDashboard tabs={tabs} />;
  return (
    <SheetsCloseOnBack.Provider value={phone}>
      <div className={phone ? "px-4 pb-8" : "px-4 py-6 md:px-6"}>
        <h1 className={phone ? "sr-only" : "mb-2 text-primary"}>{phone ? "Money" : "MONEY"}</h1>
        {tabs}
        {isGuest && <p className="mb-3 text-sm text-muted-foreground">Sample data. Register to keep your own.</p>}
        <NudgeBanner className="mb-3" />
        {plan ? <MoneyPlan /> : <PhoneMoney />}
      </div>
    </SheetsCloseOnBack.Provider>
  );
}

function ViewTabs({ plan, onChange }: { plan: boolean; onChange: (plan: boolean) => void }) {
  const group = useId();
  return (
    <div role="group" aria-label="Money view" className="mb-3 flex gap-6 border-b border-border">
      {[false, true].map((p) => (
        <button key={String(p)} type="button" aria-pressed={p === plan} onClick={() => onChange(p)} className={cn("relative flex min-h-12 items-center gap-2 font-medium transition-colors", p === plan ? "text-foreground" : "text-muted-foreground")}>
          {p ? <Target className="size-4" aria-hidden /> : <ChartNoAxesColumn className="size-4" aria-hidden />}
          {p ? "Plan" : "Spending"}
          {p === plan && <motion.span layoutId={group} aria-hidden className="absolute inset-x-0 -bottom-px h-0.5 bg-primary" transition={{ type: "spring", bounce: 0.18, duration: 0.4 }} />}
        </button>
      ))}
    </div>
  );
}

function BudgetDashboard({ tabs }: { tabs: ReactNode }) {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  // The selected period lives in the URL so it survives a reload and shared
  // links open the same day, week or month.
  const period = budgetPeriodFrom(searchParams.get("period"));
  const anchor = budgetDateFrom(searchParams.get("date"));
  const weekStart = useWeekStart();
  const bounds = budgetPeriodBounds(period, anchor, weekStart);
  const today = todayISODate();
  const { data: periodBudget, isLoading: periodBudgetLoading } = usePeriodBudget(period, anchor);
  // Today and this week are read from the outlook, as on Home and a phone.
  const byOutlook = period !== "month" && bounds.start_date <= today && today <= bounds.end_date;
  const { data: outlook, isLoading: outlookLoading } = useOutlook();

  const { data: expensesData, isLoading: expensesLoading } = useExpenses(
    { start_date: bounds.start_date, end_date: bounds.end_date },
    1,
    5
  );

  // recent incomes follow the same selected period; rule entries are incomes
  const { data: incomesData, isLoading: incomesLoading } = useIncomes(
    { start_date: bounds.start_date, end_date: bounds.end_date },
    1,
    10
  );
  const { isGuest } = useAuth();
  const { showToast } = useToast();

  const [viewingExpense, setViewingExpense] = useState<Expense | null>(null);
  // The kind of a new entry being added, in the shared new-entry sheet.
  const [newEntry, setNewEntry] = useState<"expense" | "income" | null>(null);
  const [editingIncome, setEditingIncome] = useState<Income | null>(null);

  const selectPeriod = (nextPeriod: BudgetPeriod, nextDate: string) => {
    const params = new URLSearchParams(searchParams);
    params.set("period", nextPeriod);
    params.set("date", nextDate);
    setSearchParams(params);
  };

  // check for query param to open expense dialog (deep linking support)
  useEffect(() => {
    const openExpense = searchParams.get("openExpense");
    if (openExpense === "true") {
      setNewEntry("expense");
      // remove the sheet param but keep the selected period
      const params = new URLSearchParams(searchParams);
      params.delete("openExpense");
      navigate({ pathname: "/dashboard/budget", search: params.toString() }, { replace: true });
    }
  }, [searchParams, navigate]);

  const updateExpense = useUpdateExpense();
  const deleteExpense = useDeleteExpense();
  const updateIncome = useUpdateIncome();
  const deleteIncome = useDeleteIncome();

  const displayExpenses = expensesData?.data || [];
  // The same category and tag chips the Expenses page shows.
  const { data: expenseCategories = [] } = useKindCategories("expense");
  const expenseCategoryById = useMemo(() => new Map(expenseCategories.map((c) => [c.id, c])), [expenseCategories]);
  const { data: tags = [] } = useTags();
  const expenseTagIds = useEntryTags("expense");
  const displayIncomes = incomesData?.data || [];

  const handleActionClick = () => {
    if (isGuest) {
      showToast("Guest user is read-only. Create an account to save changes", "warning");
    }
  };

  const handleEditExpense = async (data: CreateExpenseRequest | UpdateExpenseRequest) => {
    if (!viewingExpense) return;
    try {
      await updateExpense.mutateAsync({ id: viewingExpense.id, data });
    } catch (error) {
      if (error instanceof GuestBlockedError) {
        showToast(error.message, "warning");
        return;
      }
      // ExpenseForm shows the failure and keeps the form open so the owner
      // can fix it.
      throw error;
    }
    showToast("Expense updated successfully", "success");
    setViewingExpense(null);
  };

  const handleDeleteExpense = async (id: string) => {
    try {
      await deleteExpense.mutateAsync(id);
      showToast("Expense deleted successfully", "success");
      setViewingExpense(null);
    } catch (error) {
      if (error instanceof GuestBlockedError) {
        showToast(error.message, "warning");
      } else {
        showToast("Failed to delete expense", "error");
      }
    }
  };

  const handleUpdateIncome = async (data: UpdateIncomeRequest) => {
    if (!editingIncome) return;
    try {
      await updateIncome.mutateAsync({ id: editingIncome.id, data });
    } catch (error) {
      if (error instanceof GuestBlockedError) {
        showToast(error.message, "warning");
        return;
      }
      // IncomeForm shows the failure and keeps the form open so the owner
      // can fix it.
      throw error;
    }
    showToast("Income updated successfully", "success");
    setEditingIncome(null);
  };

  const handleDeleteIncome = async (income: Income) => {
    try {
      await deleteIncome.mutateAsync(income.id);
      showToast("Income deleted successfully", "success");
      setEditingIncome(null);
    } catch (error) {
      if (error instanceof GuestBlockedError) {
        showToast(error.message, "warning");
      } else {
        showToast("Failed to delete income", "error");
      }
    }
  };

  return (
    <div className="px-4 md:px-6 py-6">
      {/* Header */}
      <motion.div
        className="mb-2"
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
      >
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="text-primary">MONEY</h1>
            {isGuest && (
              <Badge variant="outline" className="bg-accent/10 text-accent border-accent/30">
                Demo Mode
              </Badge>
            )}
          </div>
          {isGuest && <p className="text-sm text-muted-foreground">Sample data. Register to keep your own.</p>}
        </div>
      </motion.div>

      {tabs}
      <Actions
        className="mb-4"
        items={[
          { icon: ArrowUpRight, label: "Add expense", onClick: () => setNewEntry("expense"), disabled: isGuest, title: isGuest ? READ_ONLY : undefined },
          { icon: ArrowDownLeft, label: "Add income", onClick: () => setNewEntry("income"), disabled: isGuest, title: isGuest ? READ_ONLY : undefined },
          { icon: ReceiptText, label: "All expenses", to: "/dashboard/budget/expenses" },
          { icon: Banknote, label: "All incomes", to: "/dashboard/budget/incomes" },
        ]}
      />
      <NudgeBanner className="mb-4" />
      <SectionReveal className="mb-4">
        <BudgetPeriodSelector period={period} date={anchor} onChange={selectPeriod} />
      </SectionReveal>

      <SectionReveal className="mb-3 grid gap-3 xl:grid-cols-12" delay={0.06}>
        <PeriodBudgetCard
          className="xl:col-span-8"
          data={periodBudget}
          isLoading={periodBudgetLoading || (byOutlook && outlookLoading)}
          outlook={byOutlook ? outlook : undefined}
          isPast={(periodBudget?.end_date ?? bounds.end_date) < today}
        />
        <MoneyOnHandCard className="xl:col-span-4" />
      </SectionReveal>

      <SectionReveal className="mb-3 grid gap-3 md:grid-cols-12" delay={0.12}>
        <CashFlowCard period={period} className={cn(CARD, "md:col-span-6 lg:col-span-7")} />
        <ComingUpCard className={cn(CARD, "md:col-span-6 lg:col-span-5")} />
      </SectionReveal>

      <SectionReveal className="mb-3 grid gap-3 lg:grid-cols-12" delay={0.18}>
        <WhereItWentCard period={period} date={anchor} className={cn(CARD, "lg:col-span-7")} />
        <SpendingCalendarCard date={anchor} onSelectDay={(date) => selectPeriod("day", date)} className={cn(CARD, "lg:col-span-5")} />
      </SectionReveal>

      {/* Recent Transactions */}
      <motion.div
        className="grid grid-cols-1 gap-3 lg:grid-cols-3"
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, delay: 0.25 }}
      >
        {/* Recent Incomes */}
        <Card className="min-w-0 rounded-xl shadow-none">
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle>Recent Incomes</CardTitle>
                <CardDescription>This period</CardDescription>
              </div>
              <Link to="/dashboard/budget/incomes">
                <Button variant="ghost" size="sm">
                  View All
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
            </div>
          </CardHeader>
          <CardContent>
            {incomesLoading ? (
              <div className="space-y-4">
                {[...Array(3)].map((_, i) => (
                  <div key={i} className="flex items-center space-x-4 animate-pulse">
                    <div className="h-10 w-10 bg-muted rounded-full" />
                    <div className="flex-1 space-y-2">
                      <div className="h-4 w-3/4 bg-muted rounded" />
                      <div className="h-3 w-1/2 bg-muted rounded" />
                    </div>
                    <div className="h-6 w-20 bg-muted rounded" />
                  </div>
                ))}
              </div>
            ) : displayIncomes.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">
                <p>No incomes in the selected period</p>
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-4"
                  disabled={isGuest}
                  title={isGuest ? "Guest user is read-only. Create an account to save changes" : undefined}
                  onClick={() => { handleActionClick(); if (!isGuest) setNewEntry("income"); }}
                >
                  <Plus className="h-4 w-4" />
                  Add your first income
                </Button>
              </div>
            ) : (
              <div className="divide-y divide-border/60">
                {displayIncomes.map((income) => {
                  const skipped = income.status === "skipped";
                  return (
                    <div
                      key={income.id}
                      className={`-mx-2 flex items-center justify-between gap-3 rounded-md px-2 py-2.5 transition-colors cursor-pointer hover:bg-accent/50 ${skipped ? 'bg-red-500/5' : ''}`}
                      onClick={() => setEditingIncome(income)}
                    >
                      <div className="flex-1 min-w-0">
                        <div className={`flex items-center gap-2 font-medium ${skipped ? 'line-through text-muted-foreground' : ''}`}>
                          <span className="truncate">{income.description || (skipped ? "Skipped Income" : "Income")}</span>
                          {income.source_rule_id && (
                            <Badge variant="secondary" className="text-xs">
                              recurring
                            </Badge>
                          )}
                          {skipped && (
                            <Badge variant="destructive" className="text-xs">
                              Skipped
                            </Badge>
                          )}
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {safeFormat(income.date, (d) => formatDistanceToNow(d, { addSuffix: true }))}
                        </p>
                      </div>
                      <div className="text-right ml-4">
                        <p className={`font-semibold font-mono tabular-nums shrink-0 ${skipped ? 'text-red-600' : 'text-green-600'}`}>
                          {skipped ? formatPeso(Math.abs(Number(income.amount)), income.currency) : formatSigned(income.amount, "income", income.currency)}
                          <InPesos currency={income.currency} php={income.amount_php} />
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Recent Expenses */}
        <Card className="min-w-0 rounded-xl shadow-none lg:col-span-2">
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle>Recent Expenses</CardTitle>
                <CardDescription>This period</CardDescription>
              </div>
              <Link to="/dashboard/budget/expenses">
                <Button variant="ghost" size="sm">
                  View All
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
            </div>
          </CardHeader>
          <CardContent>
            {expensesLoading ? (
              <div className="space-y-4">
                {[...Array(3)].map((_, i) => (
                  <div key={i} className="flex items-center space-x-4 animate-pulse">
                    <div className="h-10 w-10 bg-muted rounded-full" />
                    <div className="flex-1 space-y-2">
                      <div className="h-4 w-3/4 bg-muted rounded" />
                      <div className="h-3 w-1/2 bg-muted rounded" />
                    </div>
                    <div className="h-6 w-20 bg-muted rounded" />
                  </div>
                ))}
              </div>
            ) : displayExpenses.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">
                {isGuest ? (
                  <div className="space-y-2">
                    <p>No sample expenses available.</p>
                    <p className="text-xs">Register to create your own budget and track expenses.</p>
                  </div>
                ) : (
                  <>
                    <p>No expenses in the selected period</p>
                    <Button 
                      variant="outline" 
                      size="sm" 
                      className="mt-4"
                      disabled={isGuest}
                      onClick={() => { handleActionClick(); if (!isGuest) setNewEntry("expense"); }}
                    >
                      <Plus className="h-4 w-4" />
                      Add your first expense
                    </Button>
                  </>
                )}
              </div>
            ) : (
              <div className="divide-y divide-border/60">
                <AnimatePresence>
                {displayExpenses.map((expense, i) => (
                  <EnterItem
                    as="div"
                    index={i}
                    layout
                    key={expense.id}
                    className="-mx-2 flex items-center justify-between gap-3 rounded-md px-2 py-2.5 transition-colors cursor-pointer hover:bg-accent/50"
                    onClick={() => setViewingExpense(expense)}
                  >
                    <div className="flex-1 min-w-0">
                      <p className="font-medium truncate">{expense.description}</p>
                      <div className="mt-1 flex flex-wrap gap-1.5">
                        <CategoryChip category={expense.category_id ? expenseCategoryById.get(expense.category_id) : undefined} />
                        {tagsOf(expenseTagIds.get(expense.id), tags).map((t) => (
                          <TagChip key={t.id} tag={t} />
                        ))}
                        <PriorityChip priority={expense.priority} />
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {safeFormat(expense.expense_date, (d) => formatDistanceToNow(d, { addSuffix: true }))}
                      </p>
                    </div>
                    <div className="text-right ml-4">
                      <p className="font-semibold font-mono tabular-nums shrink-0 text-expense">
                        {formatSigned(expense.amount, "expense", expense.currency)}
                        <InPesos currency={expense.currency} php={expense.amount_php} />
                      </p>
                    </div>
                  </EnterItem>
                ))}
                </AnimatePresence>
              </div>
            )}
          </CardContent>
        </Card>
      </motion.div>

      {/* Edit Income Dialog */}
      <Dialog open={!!editingIncome} onOpenChange={() => setEditingIncome(null)}>
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle>Edit Income</DialogTitle>
          </DialogHeader>
          {editingIncome && (
            <IncomeForm
              initialData={{
                id: editingIncome.id,
                amount: editingIncome.amount,
                currency: editingIncome.currency,
                date: editingIncome.date,
                occurred_at: editingIncome.occurred_at,
                description: editingIncome.description,
                category_id: editingIncome.category_id,
                source_rule_id: editingIncome.source_rule_id,
              }}
              onSubmit={handleUpdateIncome}
              onCancel={() => setEditingIncome(null)}
              isLoading={updateIncome.isPending}
            />
          )}
          {editingIncome && (
            <div className="mt-4 pt-4 border-t">
              <Button
                variant="destructive"
                className="w-full"
                onClick={() => handleDeleteIncome(editingIncome)}
                disabled={deleteIncome.isPending}
              >
                Delete Income
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <ExpenseDetailDialog
        expense={viewingExpense}
        open={!!viewingExpense}
        onOpenChange={(open) => {
          if (!open) {
            setViewingExpense(null);
          }
        }}
        onEdit={handleEditExpense}
        onDelete={handleDeleteExpense}
        showToast={showToast}
        isGuest={isGuest}
      />

      <EntrySheet kind={newEntry ?? "expense"} target={newEntry ? { mode: "new" } : null} onClose={() => setNewEntry(null)} />
    </div>
  );
}
