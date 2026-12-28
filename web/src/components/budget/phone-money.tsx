import { InPesos } from "@/components/budget/in-pesos";
import { useEffect, useId, useMemo, useState, type ReactNode } from "react";
import { format, parseISO } from "date-fns";
import {
  AlertTriangle, ArrowDownLeft, ArrowUpRight, Banknote, CalendarClock, ChartPie, ChevronDown, ChevronLeft, ChevronRight, Clock, History, Hourglass, Info,
  Receipt, ReceiptText, Repeat, Wallet,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useSearchParams } from "react-router-dom";
import { Odometer } from "@/components/ui/odometer";
import { SelectionPill } from "@/components/ui/selection-pill";
import { useToast } from "@/components/ui/toast";
import { useAuth } from "@/contexts/auth-context";
import { saveFailureMessage, useCashFlow, useCurrentTotalMoney, usePeriodBudget } from "@/hooks/use-budget";
import { entryInput, useEntries, useKindCategories, useSaveEntry } from "@/hooks/use-ledger";
import { useOutlook } from "@/hooks/use-outlook";
import { useUserTimezone } from "@/hooks/use-user-timezone";
import {
  BUDGET_PERIODS,
  BUDGET_PERIOD_LABELS,
  budgetDateFrom,
  budgetPeriodBounds,
  budgetPeriodFrom,
  budgetPeriodTitle,
  stepBudgetDate,
  todayISODate,
} from "@/lib/budget-period";
import { PICK_ANOTHER_CATEGORY } from "@/lib/category-error";
import { wholePeso } from "@/lib/day-money";
import { clockLabel, formatPeso } from "@/lib/format";
import { clockOf, signed, type Entry, type LedgerKind } from "@/lib/ledger";
import type { Outlook } from "@/lib/outlook";
import { BARS, barTick, bucketsFor, daysOf, periodName, periodsBack } from "@/lib/phone-money";
import { cn } from "@/lib/utils";
import { useWeekStart } from "@/lib/week-start";
import type { BudgetPeriod, Category, PeriodBudgetResponse } from "@/types/api";
import { ComingUpCard } from "./coming-up-card";
import { EntryViewer } from "./entry-viewer";
import { CategoryChip } from "./ledger/chips";
import { EntrySheet } from "./ledger/entry-sheet";
import { SheetsCloseOnBack } from "./ledger/use-sheet-close";
import { Actions, Tile, Tiles } from "./money-tiles";
import { SpendingCalendarCard } from "./spending-calendar-card";
import { WaitingLine } from "./waiting-line";
import { WhereItWentCard } from "./where-it-went-card";

const CAPS = "font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground";
const EASE = [0.22, 1, 0.36, 1] as const;
const ICON_BUTTON = "grid size-11 place-items-center rounded-lg text-muted-foreground active:bg-muted";
// Rows listed before the rest wait for a tap.
const SHOWN = 12;

// PhoneMoney is Money on a phone (coregateway#241): what is left, the
// spending behind it, and what it went on. The other figures fold away.
export function PhoneMoney() {
  const [params, setParams] = useSearchParams();
  const { isGuest } = useAuth();
  const weekStart = useWeekStart();
  const today = todayISODate();
  const period = budgetPeriodFrom(params.get("period"));
  const date = budgetDateFrom(params.get("date"));
  const bounds = budgetPeriodBounds(period, date, weekStart);
  const back = periodsBack(period, date, today, weekStart);
  const name = periodName(period, back, bounds);
  const budget = usePeriodBudget(period, date);
  const outlook = useOutlook();
  const [open, setOpen] = useState<{ kind: LedgerKind; id: string } | null>(null);
  const [adding, setAdding] = useState<LedgerKind | null>(null);

  // Not a step in history: Back goes Home, not through every period seen.
  const show = (p: BudgetPeriod, d: string) => setParams({ period: p, date: d }, { replace: true });
  // From where the browser is, not the last render: quick taps beat it.
  const step = (by: 1 | -1) => show(period, stepBudgetDate(period, budgetDateFrom(new URLSearchParams(window.location.search).get("date")), by));
  // A link can open the new-expense sheet; the address then forgets it.
  const wantsNew = params.get("openExpense") === "true";
  useEffect(() => {
    if (!wantsNew) return;
    if (!isGuest) setAdding("expense");
    setParams({ period, date }, { replace: true });
  }, [wantsNew, isGuest, setParams, period, date]);

  const expenses = useEntries("expense");
  const incomes = useEntries("income");
  const entries = useMemo(() => [...(expenses.data ?? []), ...(incomes.data ?? [])], [expenses.data, incomes.data]);

  return (
    <SheetsCloseOnBack.Provider value>
      <div>
        <PeriodTabs period={period} onChange={(p) => show(p, date)} />
        <div className="mt-2 -mr-2 flex min-h-11 items-center">
          <span className={cn("flex-1", CAPS)} aria-live="polite">
            {budgetPeriodTitle(period, bounds.start_date, bounds.end_date)}
          </span>
          {back !== 0 && (
            <button type="button" onClick={() => show(period, today)} className="min-h-11 px-3 text-sm font-medium text-primary">
              Today
            </button>
          )}
          <button type="button" aria-label="Previous period" onClick={() => step(-1)} className={ICON_BUTTON}>
            <ChevronLeft className="size-5" aria-hidden />
          </button>
          <button type="button" aria-label="Next period" onClick={() => step(1)} className={ICON_BUTTON}>
            <ChevronRight className="size-5" aria-hidden />
          </button>
        </div>
        <Figure period={period} name={name} outlook={back === 0 ? outlook : null} budget={budget} />
        <WaitingLine from={bounds.start_date} to={bounds.end_date} className="mt-1" />
        <Actions
          className="mt-5"
          items={[
            { icon: ArrowUpRight, label: "Add expense", onClick: () => setAdding("expense"), disabled: isGuest },
            { icon: ArrowDownLeft, label: "Add income", onClick: () => setAdding("income"), disabled: isGuest },
            { icon: ReceiptText, label: "All expenses", to: "/dashboard/budget/expenses" },
            { icon: Banknote, label: "All incomes", to: "/dashboard/budget/incomes" },
          ]}
        />
        <Bars period={period} back={back} onPick={(d) => show(period, d)} />
        <Glance budget={budget.data} period={period} back={back} />
        <EntryList
          key={`${period}-${bounds.start_date}`}
          days={daysOf(entries, bounds, today)}
          loading={expenses.isLoading || incomes.isLoading}
          failed={expenses.isError || incomes.isError}
          name={name}
          grouped={period !== "day"}
          onOpen={(e) => setOpen({ kind: e.kind, id: e.id })}
        />
        <Rest budget={budget.data} period={period} date={date} back={back} onDay={(d) => show("day", d)} />
      </div>

      {open && <EntryViewer kind={open.kind} id={open.id} onClose={() => setOpen(null)} />}
      <EntrySheet kind={adding ?? "expense"} target={adding ? { mode: "new" } : null} onClose={() => setAdding(null)} />
    </SheetsCloseOnBack.Provider>
  );
}

function PeriodTabs({ period, onChange }: { period: BudgetPeriod; onChange: (p: BudgetPeriod) => void }) {
  const group = useId();
  return (
    <div role="group" aria-label="Budget period" className="grid grid-cols-3 rounded-lg border border-border p-0.5">
      {BUDGET_PERIODS.map((p) => (
        <button
          key={p}
          type="button"
          aria-pressed={p === period}
          onClick={() => onChange(p)}
          className={cn("relative isolate min-h-10 rounded-md text-sm font-medium transition-colors", p === period ? "text-foreground" : "text-muted-foreground")}
        >
          {p === period && <SelectionPill group={group} className="rounded-md bg-muted" />}
          {BUDGET_PERIOD_LABELS[p]}
        </button>
      ))}
    </div>
  );
}

type Read<T> = { data?: T; isLoading: boolean };

// Figure is the one that matters for the period: what is left of today's or
// this week's budget, going by the owner's usual week; where this month is
// heading; or, for any other period, what it cost.
function Figure({ period, name, outlook, budget }: { period: BudgetPeriod; name: string; outlook: Read<Outlook> | null; budget: Read<PeriodBudgetResponse> }) {
  const { data: o, isLoading } = outlook ?? { data: undefined, isLoading: false };
  if (outlook ? isLoading && !o : budget.isLoading) return <div className="mt-1 h-22 animate-pulse rounded-lg bg-muted" role="status" aria-label="Loading your money" />;
  if (outlook ? !o : !budget.data) return <p className="mt-1 text-muted-foreground">Couldn't load your money.</p>;
  if (!o) return <Big amount={Number(budget.data!.spent)}>spent {name}</Big>;
  const { today: t, forecast: f } = o;
  if (period === "month") {
    return f.month ? (
      <Big amount={f.month.mid}>
        likely this month, {wholePeso(f.month_spent)} spent so far
        <br />
        Between {wholePeso(f.month.low)} and {wholePeso(f.month.high)} by {format(parseISO(f.month_ends), "d MMM")}
      </Big>
    ) : (
      <Big amount={f.month_spent}>spent this month</Big>
    );
  }
  const [left, spent, all] = period === "day" ? [t.left, t.spent, t.budget] : [t.week_left, t.week_spent, t.week_budget];
  return (
    <>
      <Big amount={Math.abs(left)} over={left < 0}>
        {left < 0 ? "over" : "left"} {name}, {wholePeso(spent)} of {wholePeso(all)} spent
      </Big>
      <Why o={o} />
    </>
  );
}

function Big({ amount, over, children }: { amount: number; over?: boolean; children: ReactNode }) {
  // Up when over, down when not: never better than it is.
  const n = over ? Math.ceil(amount) : Math.floor(amount);
  return (
    <div data-testid="money-left">
      <p className={cn("font-semibold leading-none tracking-tighter tabular-nums", over && "text-destructive")} style={{ fontSize: `min(3.75rem, ${Math.floor(150 / wholePeso(n).length)}vw)` }}>
        <Odometer value={n} format={wholePeso} />
      </p>
      <p className="mt-2 text-muted-foreground">{children}</p>
    </div>
  );
}

// Why says where the budget comes from.
function Why({ o }: { o: Outlook }) {
  const [open, setOpen] = useState(false);
  const { basis, usual_day, week_budget, week_ends } = o.today;
  return (
    <div>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex min-h-11 items-center gap-1.5 text-sm font-medium text-primary">
        <Info className="size-4" aria-hidden />
        Where this comes from
      </button>
      {open && (
        <p className="pb-2 text-sm text-muted-foreground">
          {basis === "usual" && `What is left of your usual ${wholePeso(week_budget)} week, shared over the days to ${format(parseISO(week_ends), "EEEE")}, bills and trips aside.`}
          {basis === "money" && `What your money can carry for 30 days, as your usual ${wholePeso(usual_day ?? 0)} a day is more than it can.`}
          {basis === "new" && "Your money shared over the next 30 days, until there is a usual week to go by."}
        </p>
      )}
    </div>
  );
}

// Bars is what was spent in each of seven periods; one tapped is shown.
function Bars({ period, back, onPick }: { period: BudgetPeriod; back: number; onPick: (date: string) => void }) {
  const count = bucketsFor(back);
  const { data, isLoading, isError } = useCashFlow(period, count ?? BARS);
  const buckets = data?.buckets ?? [];
  const shown = buckets.slice(0, BARS);
  const max = Math.max(1, ...shown.map((b) => Number(b.spent)));
  const chosen = buckets.length - 1 - back;
  if (count === null || (!isLoading && (isError || shown.length === 0))) {
    return <p className="mt-6 text-sm text-muted-foreground">{count === null ? "The chart goes back a year." : "Couldn't load the chart."}</p>;
  }
  if (isLoading) return <div className="mt-6 h-36 animate-pulse rounded-lg bg-muted" />;
  return (
    <div className="mt-6 flex h-36 gap-1.5" role="group" aria-label="Spending over time">
      {shown.map((b, i) => {
        const on = i === chosen;
        const spent = Number(b.spent);
        return (
          <button
            key={i}
            type="button"
            aria-pressed={on}
            aria-label={`${budgetPeriodTitle(period, b.start_date, b.end_date)}: ${formatPeso(spent)} spent`}
            onClick={() => onPick(b.start_date)}
            className="flex min-w-0 flex-1 flex-col justify-end rounded-t-md outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="relative w-full flex-1 overflow-hidden rounded-t-sm border-b border-border">
              <motion.span
                aria-hidden
                className={cn("absolute inset-0 rounded-t-sm transition-colors duration-200", on ? "bg-primary" : "bg-muted-foreground/30")}
                initial={{ y: "100%" }}
                animate={{ y: `${(1 - Math.max(0, spent) / max) * 100}%` }}
                transition={{ duration: 0.45, ease: EASE, delay: i * 0.012 }}
              />
            </span>
            <span className={cn("h-6 whitespace-nowrap pt-2 text-center font-mono text-[11px] leading-none tracking-tight", on ? "text-foreground" : "text-muted-foreground")}>
              {barTick(period, b.start_date)}
            </span>
          </button>
        );
      })}
    </div>
  );
}

const dayLabel = (date: string, today: string) => (date === today ? "Today" : format(parseISO(date), "EEE d MMM"));

function EntryList({
  days,
  loading,
  failed,
  name,
  grouped,
  onOpen,
}: {
  days: { date: string; entries: Entry[] }[];
  loading: boolean;
  failed: boolean;
  name: string;
  grouped: boolean;
  onOpen: (e: Entry) => void;
}) {
  const { data: spent = [] } = useKindCategories("expense");
  const { data: earned = [] } = useKindCategories("income");
  const categories = useMemo(() => new Map([...spent, ...earned].map((c) => [c.id, c])), [spent, earned]);
  const [all, setAll] = useState(false);
  const today = todayISODate();
  const total = days.reduce((n, d) => n + d.entries.length, 0);
  let room = all ? Infinity : SHOWN;
  const shown = days.flatMap((d) => {
    const entries = d.entries.slice(0, Math.max(0, room));
    room -= entries.length;
    return entries.length > 0 ? [{ ...d, entries }] : [];
  });
  return (
    <section aria-label="Entries" className="mt-7">
      {failed && <p className="text-sm text-muted-foreground">Couldn't load every entry.</p>}
      {total === 0 && !failed && (loading ? <div className="h-32 animate-pulse rounded-lg bg-muted" /> : <p className="border-y border-border py-5 text-muted-foreground">Nothing recorded {name}.</p>)}
      {shown.map((d) => (
        <div key={d.date} className="mb-4">
          {grouped && <h2 className={cn("pb-1", CAPS)}>{dayLabel(d.date, today)}</h2>}
          <ul className="divide-y divide-border border-y border-border">
            {d.entries.map((e) => (
              <Row key={`${e.kind}-${e.id}`} entry={e} category={e.categoryId ? categories.get(e.categoryId) : undefined} choices={spent} onOpen={() => onOpen(e)} />
            ))}
          </ul>
        </div>
      ))}
      {total > SHOWN && !all && (
        <button type="button" onClick={() => setAll(true)} className="min-h-11 w-full text-sm font-medium text-primary">
          Show all {total}
        </button>
      )}
    </section>
  );
}

// Row is one entry. An expense with no category asks for one in place; any
// other opens its sheet.
function Row({ entry: e, category, choices, onOpen }: { entry: Entry; category?: Category; choices: Category[]; onOpen: () => void }) {
  const [asking, setAsking] = useState(false);
  const save = useSaveEntry(e.kind);
  const zone = useUserTimezone().data?.timezone;
  const { showToast } = useToast();
  const skipped = e.status === "skipped";
  const asks = e.kind === "expense" && !e.categoryId && !skipped && e.queued?.state !== "refused";
  const at = clockOf(e.occurredAt, zone);
  const about = asks ? "What was it for?" : skipped ? "Skipped" : e.kind === "income" ? "Income" : "No category";

  const pick = async (categoryId: string) => {
    try {
      await save.mutateAsync({ id: e.id, input: entryInput(e, { categoryId }, zone), original: e });
      setAsking(false);
    } catch (err) {
      showToast(saveFailureMessage(err, "Couldn't save the category: ", PICK_ANOTHER_CATEGORY), "error");
    }
  };

  return (
    <li>
      <button
        type="button"
        aria-expanded={asks ? asking : undefined}
        onClick={asks ? () => setAsking(!asking) : onOpen}
        className={cn("flex min-h-15 w-full items-center gap-3 py-2 text-left outline-none focus-visible:bg-muted", skipped && "opacity-55")}
      >
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            <span className="truncate font-medium">{e.description || "(no description)"}</span>
            {e.ruleId && <Repeat role="img" aria-label="From a rule" className="size-3.5 shrink-0 text-muted-foreground" />}
          </span>
          {category && !skipped ? (
            <span className="mt-1 flex items-center gap-2 text-sm text-muted-foreground">
              <span className="flex min-w-0 overflow-hidden rounded-full">
                <CategoryChip category={category} icon />
              </span>
              {at && <span className="shrink-0">{clockLabel(at)}</span>}
            </span>
          ) : (
            <span className={cn("block truncate text-sm first-letter:uppercase", asks ? "text-[var(--chart-4)]" : "text-muted-foreground")}>{at ? `${clockLabel(at)}, ${asks ? "what was it for?" : about}` : about}</span>
          )}
        </span>
        {e.queued?.state === "refused" ? (
          <AlertTriangle role="img" aria-label="Couldn't send" className="size-4 shrink-0 text-destructive" />
        ) : (
          e.queued && <Clock role="img" aria-label="Waiting to send" className="size-3.5 shrink-0 text-muted-foreground" />
        )}
        <span className={cn("shrink-0 font-mono text-[15px] tabular-nums", e.kind === "income" ? "text-[var(--chart-2)]" : "text-expense", skipped && "line-through")}>
          {signed(e.kind, e.amount, e.currency)}
          <InPesos currency={e.currency} php={e.amountPHP} approx={e.estimated} />
        </span>
      </button>
      <AnimatePresence initial={false}>
        {asks && asking && (
          <motion.div className="overflow-hidden" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.25, ease: EASE }}>
            <div role="group" aria-label={`Category for ${e.description || "this expense"}`} className="flex flex-wrap gap-2 pt-1 pb-3">
              {choices.map((c) => (
                <button key={c.id} type="button" disabled={save.isPending} onClick={() => void pick(c.id)} className="min-h-11 rounded-lg border border-border bg-card px-3.5 text-sm font-medium active:bg-muted disabled:opacity-50">
                  <span className="inline-block first-letter:uppercase">{c.name}</span>
                </button>
              ))}
              <button type="button" onClick={onOpen} className="min-h-11 px-3 text-sm font-medium text-primary">
                Open it
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </li>
  );
}

const REST_OPEN = "money:rest-open";
const readRest = () => {
  try {
    return localStorage.getItem(REST_OPEN) === "1";
  } catch {
    return false;
  }
};

// Rest is every other figure, read only once it is opened. It stays as it
// was left, on this device.
function Rest(props: { budget?: PeriodBudgetResponse; period: BudgetPeriod; date: string; back: number; onDay: (date: string) => void }) {
  const [open, setOpen] = useState(readRest);
  const toggle = () => {
    setOpen(!open);
    try {
      localStorage.setItem(REST_OPEN, open ? "0" : "1");
    } catch {
      // A private window may refuse storage; it still opens.
    }
  };
  return (
    <section className="mt-4 border-t border-border">
      <h2>
        <button type="button" aria-expanded={open} onClick={toggle} className="flex min-h-14 w-full items-center justify-between font-semibold">
          <span className="flex items-center gap-2">
            <ChartPie className="size-4 text-primary" aria-hidden />
            Categories and calendar
          </span>
          <ChevronDown className={cn("size-5 text-muted-foreground transition-transform duration-200", open && "rotate-180")} aria-hidden />
        </button>
      </h2>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div className="overflow-hidden" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.3, ease: EASE }}>
            <Figures {...props} />
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}

const NONE = "...";

// Glance is the four figures behind the big one.
function Glance({ budget, period, back }: { budget?: PeriodBudgetResponse; period: BudgetPeriod; back: number }) {
  const { data: hand } = useCurrentTotalMoney();
  const total = Number(hand?.total_money ?? 0);
  return (
    <Tiles className="mt-6">
      <Tile icon={Wallet} label="On hand" value={hand ? wholePeso(total) : NONE} bad={total < 0} />
      {back > 0 ? (
        <Tile icon={History} label={`The ${period} before`} value={budget ? wholePeso(Number(budget.previous_spent_total)) : NONE} />
      ) : (
        <Tile icon={Receipt} label="Bills due" value={budget ? wholePeso(Number(budget.bills_still_due)) : NONE} />
      )}
      <Tile icon={ArrowDownLeft} colour="var(--chart-2)" label="Money in" value={budget ? wholePeso(Number(budget.funded)) : NONE} />
      <Tile icon={ArrowUpRight} colour="var(--destructive)" label="Money out" value={budget ? wholePeso(Number(budget.spent)) : NONE} />
    </Tiles>
  );
}

function Figures({ budget, period, date, back, onDay }: { budget?: PeriodBudgetResponse; period: BudgetPeriod; date: string; back: number; onDay: (date: string) => void }) {
  const { data: hand } = useCurrentTotalMoney();
  // The Plan tab's figure, so "Lasts" means one thing.
  const lasts = useOutlook().data?.money.lasts_days ?? null;
  const card = "rounded-xl shadow-none";
  return (
    <div className="space-y-2 pb-2">
      <Tiles>
        {hand && <Tile icon={CalendarClock} label="Planned" value={wholePeso(Number(hand.committed))} note="Dated after today." />}
        {lasts !== null && <Tile icon={Hourglass} label="Lasts" value={`${lasts} ${lasts === 1 ? "day" : "days"}`} note="At your usual pace, savings aside." />}
        {budget && back === 0 && (
          <Tile icon={History} label={period === "day" ? "This time yesterday" : `Same point last ${period}`} value={wholePeso(Number(budget.previous_spent_to_point))} note="Spent by then." />
        )}
      </Tiles>
      <WhereItWentCard period={period} date={date} className={card} />
      <ComingUpCard className={card} />
      <SpendingCalendarCard
        date={date}
        className={card}
        onSelectDay={(d) => {
          onDay(d);
          document.querySelector("main")?.scrollTo({ top: 0, behavior: "smooth" });
        }}
      />
    </div>
  );
}
