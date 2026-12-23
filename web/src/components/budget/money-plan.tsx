import { useEffect, useState } from "react";
import { format, parseISO } from "date-fns";
import {
  CalendarClock, CalendarDays, CalendarRange, ChartPie, Check, ChevronRight, Flag, HandCoins, Luggage, Pencil, PiggyBank, Plus, Receipt, Share, Sprout,
  Target, TrendingDown, TrendingUp, Wallet, X,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useSearchParams } from "react-router-dom";
import { FillBar } from "@/components/ui/fill-bar";
import { HoldToConfirm } from "@/components/ui/hold-to-confirm";
import { useToast } from "@/components/ui/toast";
import { useEntries } from "@/hooks/use-ledger";
import { useDismiss, useOutlook, useOutlookWrite } from "@/hooks/use-outlook";
import { todayISODate } from "@/lib/budget-period";
import { copyText } from "@/lib/feed";
import { formatPeso } from "@/lib/format";
import { createTrip, deleteTrip, moveSalary, movers, owedText, savePlan, setTripExpense, updateTrip, type Outlook, type Person, type Range, type Split, type Trip } from "@/lib/outlook";
import { cn } from "@/lib/utils";
import { EntryViewer } from "./entry-viewer";
import { BottomSheet, Field } from "./ledger/bottom-sheet";
import { useSheetClose } from "./ledger/use-sheet-close";
import { Actions, Group, Tile, TILE_LABEL, Tiles } from "./money-tiles";

const INPUT = "h-12 w-full rounded-lg border border-input bg-input-background px-3 text-base tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring dark:[color-scheme:dark]";
const MAIN = "flex min-h-12 items-center justify-center gap-2 rounded-xl bg-primary px-4 font-semibold text-primary-foreground transition-[opacity,scale] active:scale-[0.98] disabled:opacity-40";
const QUIET = "flex min-h-12 items-center justify-center gap-2 rounded-xl border border-border px-4 font-medium active:bg-muted disabled:opacity-40";

const whole = (n: number) => formatPeso(Math.round(n)).replace(/\.00$/, "");
const day = (d: string) => format(parseISO(d), "d MMM");
const amountOf = (s: string) => (s.trim() === "" ? NaN : Number(s.replace(/,/g, "")));
const valid = (n: number) => Number.isFinite(n) && n >= 0;

// MoneyPlan is Money's Plan view (coregateway#242): what the days ahead will
// likely cost, what is set aside and for what, trips, who owes what, and the
// habits it is all worked out from. What can be done is a row at the top,
// and every tile holds one figure (coregateway#244).
export function MoneyPlan() {
  const { data, isLoading } = useOutlook();
  const [params] = useSearchParams();
  const at = params.get("at");
  const ready = !!data;
  const [sheet, setSheet] = useState<Sheet>(null);
  // A nudge names the part it is about.
  useEffect(() => {
    if (at && ready) document.getElementById(`money-${at}`)?.scrollIntoView({ block: "start" });
  }, [at, ready]);
  if (!data) {
    return isLoading ? (
      <div className="space-y-3" role="status" aria-label="Loading your plan">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-40 animate-pulse rounded-xl bg-muted" />
        ))}
      </div>
    ) : (
      <p className="py-6 text-muted-foreground">Couldn't load your plan.</p>
    );
  }
  const trip = data.trips.find((t) => t.id === sheet);
  const close = () => setSheet(null);
  const toOwed = () => document.getElementById("money-owed")?.scrollIntoView({ block: "start", behavior: "smooth" });
  return (
    <>
      <Actions
        className="mb-6"
        items={[
          { icon: PiggyBank, label: "Set balances", onClick: () => setSheet("balances") },
          { icon: Luggage, label: "Add trip", onClick: () => setSheet("new-trip") },
          { icon: ChartPie, label: "Split salary", onClick: () => setSheet("split") },
          ...(data.owed.length > 0 ? [{ icon: HandCoins, label: "Get paid back", onClick: toOwed }] : []),
        ]}
      />
      <div className="grid gap-7 lg:grid-cols-2 lg:items-start lg:gap-x-6">
        <div className="grid min-w-0 gap-7">
          <Balances o={data} onOpen={setSheet} />
          <Ahead o={data} />
          <SalarySplit plan={data.plan} onOpen={setSheet} />
        </div>
        <div className="grid min-w-0 gap-7">
          <Trips trips={data.trips} onOpen={setSheet} />
          <OwedToYou people={data.owed} />
          <Habits o={data} />
        </div>
      </div>
      {sheet === "balances" && <BalancesSheet plan={data.plan} onClose={close} />}
      {sheet === "split" && <SplitSheet plan={data.plan} onClose={close} />}
      {(sheet === "new-trip" || trip) && <TripSheet key={sheet} trip={trip} onClose={close} />}
    </>
  );
}

// The sheet open over the plan: a trip's is its id.
type Sheet = "balances" | "split" | "new-trip" | (string & {}) | null;

function Balances({ o, onOpen }: { o: Outlook; onOpen: (s: Sheet) => void }) {
  const { plan, money, habits } = o;
  const cushion = plan.cushion_months;
  const goal = cushion === null ? null : cushion < 1 ? 1 : cushion < 3 ? 3 : 6;
  const edit = () => onOpen("balances");
  return (
    <Group id="plan" title="Balances" icon={Wallet}>
      <AnimatePresence initial={false}>
        {plan.salary && (
          <motion.div key={plan.salary.key} className="overflow-hidden" exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.25 }}>
            <SalaryCard salary={plan.salary} />
          </motion.div>
        )}
      </AnimatePresence>
      <Tile
        icon={Wallet}
        label="To spend"
        value={whole(money.spendable)}
        big
        bad={money.spendable < 0}
        note={money.lasts_days !== null && `Lasts about ${money.lasts_days} ${money.lasts_days === 1 ? "day" : "days"} at your usual pace.`}
      />
      <Tiles className="mt-2">
        <Tile
          icon={PiggyBank}
          colour="var(--chart-2)"
          label="Savings"
          name={`Savings, ${whole(plan.savings)}. Change`}
          value={plan.savings > 0 ? whole(plan.savings) : <span className="text-primary">Add yours</span>}
          onClick={edit}
          corner={plan.savings > 0 ? Pencil : Plus}
          note={
            plan.savings > 0 && goal !== null && habits.typical_month !== null
              ? cushion! < 6
                ? `Add ${whole(goal * habits.typical_month - plan.savings)} to cover ${goal === 1 ? "a month" : `${goal} months`}.`
                : "Covers six months."
              : "Keeps it out of your daily budget."
          }
        >
          {plan.savings > 0 && goal !== null && (
            <span className="mt-2.5 block h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
              <FillBar share={cushion! / goal} className="rounded-full bg-[var(--chart-2)]" />
            </span>
          )}
        </Tile>
        <Tile
          icon={Sprout}
          colour="var(--chart-5)"
          label="Invested"
          name={`Investments, ${whole(plan.investments)}. Change`}
          value={plan.investments > 0 ? whole(plan.investments) : <span className="text-primary">Add yours</span>}
          onClick={edit}
          corner={plan.investments > 0 ? Pencil : Plus}
          note="Keeps it out of your daily budget."
        />
      </Tiles>
    </Group>
  );
}

function Ahead({ o }: { o: Outlook }) {
  const { month, month_spent, month_ends, month_end_money, next_7_days, allowance_week } = o.forecast;
  return (
    <Group id="ahead" title="This month" icon={CalendarRange}>
      <Tiles>
        {month ? (
          <Tile icon={Target} label={`Likely spent by ${day(month_ends)}`} value={whole(month.mid)} big className="col-span-2">
            <RangeBar range={month} from={month_spent} />
          </Tile>
        ) : (
          <Tile icon={Target} label="Spent this month" value={whole(month_spent)} big className="col-span-2" note="A forecast shows after five weeks of spending." />
        )}
      </Tiles>
      <Tiles className="mt-2">
        {next_7_days && <Tile icon={CalendarDays} label="Next 7 days" value={whole(next_7_days.mid)} note={`${whole(next_7_days.low)} to ${whole(next_7_days.high)}`} />}
        {o.money.bills > 0 && <Tile icon={Receipt} label="Bills" value={whole(o.money.bills)} note="In the next 30 days." />}
        {month_end_money && <Tile icon={Flag} label={`Left ${day(month_ends)}`} value={whole(month_end_money.mid)} bad={month_end_money.mid < 0} note="If no new money comes in." />}
        {allowance_week > 0 && <Tile icon={HandCoins} label="Allowance" value={`+${whole(allowance_week)}`} note="In a usual week." />}
      </Tiles>
    </Group>
  );
}

// RangeBar is what is spent, then the stretch the month will likely end in.
function RangeBar({ range, from }: { range: Range; from: number }) {
  const max = Math.max(range.high, from, 1);
  const pct = (n: number) => `${(Math.max(0, n) / max) * 100}%`;
  return (
    <div className="mt-3">
      <div className="relative h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
        <span className="absolute inset-y-0 bg-primary/35" style={{ left: pct(range.low), right: 0 }} />
        <span className="absolute inset-y-0 left-0 bg-primary" style={{ width: pct(from) }} />
        <span className="absolute inset-y-0 w-0.5 bg-foreground" style={{ left: pct(range.mid) }} />
      </div>
      <p className="mt-1.5 flex flex-wrap justify-between gap-x-3 font-mono text-[11px] tabular-nums text-muted-foreground">
        <span className="text-primary">{whole(from)} so far</span>
        <span>
          {whole(range.low)} to {whole(range.high)}
        </span>
      </p>
    </div>
  );
}

const PARTS: { key: keyof Split; label: string; colour: string }[] = [
  { key: "everyday", label: "Everyday", colour: "var(--chart-4)" },
  { key: "savings", label: "Savings", colour: "var(--chart-2)" },
  { key: "invest", label: "Investing", colour: "var(--chart-5)" },
  { key: "fun", label: "Fun", colour: "var(--primary)" },
];

function SalarySplit({ plan, onOpen }: { plan: Outlook["plan"]; onOpen: (s: Sheet) => void }) {
  const covered = plan.cushion_months !== null && plan.cushion_months >= 1;
  return (
    <Group id="split" title="Salary split" icon={ChartPie}>
      <Tile
        label={plan.custom ? "Your own" : "Recommended"}
        onClick={() => onOpen("split")}
        corner={Pencil}
        name="Change the salary split"
        className="w-full"
        note={plan.custom ? undefined : covered ? "Save and invest the same amount now." : "Fill your savings to a month first, then invest more."}
      >
        <span className="mt-3 block w-full">
          <SplitBar split={plan.split} />
        </span>
      </Tile>
    </Group>
  );
}

function SplitBar({ split, amounts }: { split: Split; amounts?: Split }) {
  return (
    <>
      <span className="flex h-2.5 gap-0.5 overflow-hidden rounded-full" aria-hidden>
        {PARTS.map((p) => split[p.key] > 0 && <span key={p.key} style={{ flexGrow: split[p.key], background: p.colour }} />)}
      </span>
      <span className="mt-3 mb-1 grid grid-cols-2 max-[360px]:grid-cols-1 gap-x-4 gap-y-2 text-sm">
        {PARTS.map((p) => (
          <span key={p.key} className="flex items-center gap-2">
            <span className="size-2 shrink-0 rounded-full" style={{ background: p.colour }} aria-hidden />
            <span className="flex-1 text-muted-foreground">{p.label}</span>
            <span className="font-mono tabular-nums">{amounts ? whole(amounts[p.key]) : `${split[p.key]}%`}</span>
          </span>
        ))}
      </span>
    </>
  );
}

function SalaryCard({ salary }: { salary: NonNullable<Outlook["plan"]["salary"]> }) {
  const dismiss = useDismiss();
  const { save, saving } = useOutlookWrite();
  const { showToast } = useToast();
  const [savings, setSavings] = useState(String(salary.savings));
  const [invest, setInvest] = useState(String(salary.invest));
  const [s, i] = [amountOf(savings), amountOf(invest)];
  const ok = valid(s) && valid(i) && s + i <= salary.amount;
  const move = async () => {
    if (await save(() => moveSalary({ income_id: salary.income_id, savings: s, investments: i }))) showToast("Added to your balances", "success");
  };
  return (
    <div className="mb-2 rounded-xl border border-primary/50 bg-card p-3.5" role="group" aria-label="Salary to share out">
      <p className="flex items-center gap-2 font-medium">
        <Wallet className="size-4 text-primary" aria-hidden />
        {whole(salary.amount)} salary, {day(salary.date)}
      </p>
      <div className="mt-3">
        <SplitBar split={salary} amounts={salary} />
      </div>
      <p className="mt-3 text-sm text-muted-foreground">Move these in your bank app, then mark it here.</p>
      <div className="mt-3 grid grid-cols-2 gap-3">
        <Field label="To savings" htmlFor="salary-savings">
          <input id="salary-savings" inputMode="decimal" value={savings} onChange={(e) => setSavings(e.target.value)} className={INPUT} />
        </Field>
        <Field label="To investments" htmlFor="salary-invest">
          <input id="salary-invest" inputMode="decimal" value={invest} onChange={(e) => setInvest(e.target.value)} className={INPUT} />
        </Field>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3">
        <button type="button" disabled={!ok || saving} onClick={() => void move()} className={MAIN}>
          I moved it
        </button>
        <button type="button" onClick={() => dismiss(salary.key)} className={QUIET}>
          Not this one
        </button>
      </div>
    </div>
  );
}

function BalancesSheet({ plan, onClose }: { plan: Outlook["plan"]; onClose: () => void }) {
  const sheet = useSheetClose(onClose);
  const { save, saving } = useOutlookWrite();
  const [savings, setSavings] = useState(plan.savings ? String(plan.savings) : "");
  const [investments, setInvestments] = useState(plan.investments ? String(plan.investments) : "");
  const [s, i] = [savings.trim() ? amountOf(savings) : 0, investments.trim() ? amountOf(investments) : 0];
  const submit = async () => {
    if (await save(() => savePlan({ savings: s, investments: i, split: plan.custom ? plan.split : null }))) sheet.close();
  };
  return (
    <BottomSheet
      open={sheet.open}
      onOpenChange={(o) => !o && onClose()}
      title="Set balances"
      header={<h2 className="text-lg font-semibold tracking-tight">Set balances</h2>}
      footer={
        <button type="button" disabled={!valid(s) || !valid(i) || saving} onClick={() => void submit()} className={cn(MAIN, "w-full")}>
          Save
        </button>
      }
    >
      <p className="text-sm text-muted-foreground">
        Type what each account holds, and Core keeps it out of what you can spend.
      </p>
      <Field label="Savings account" htmlFor="plan-savings">
        <input id="plan-savings" inputMode="decimal" placeholder="0" value={savings} onChange={(e) => setSavings(e.target.value)} className={INPUT} />
      </Field>
      <Field label="Investments" htmlFor="plan-investments">
        <input id="plan-investments" inputMode="decimal" placeholder="0" value={investments} onChange={(e) => setInvestments(e.target.value)} className={INPUT} />
      </Field>
    </BottomSheet>
  );
}

function SplitSheet({ plan, onClose }: { plan: Outlook["plan"]; onClose: () => void }) {
  const sheet = useSheetClose(onClose);
  const { save, saving } = useOutlookWrite();
  const [split, setSplit] = useState<Record<keyof Split, string>>(() => Object.fromEntries(PARTS.map((p) => [p.key, String(plan.split[p.key])])) as Record<keyof Split, string>);
  const numbers = Object.fromEntries(PARTS.map((p) => [p.key, split[p.key].trim() ? Number(split[p.key]) : 0])) as unknown as Split;
  const total = PARTS.reduce((n, p) => n + numbers[p.key], 0);
  const ok = total === 100 && PARTS.every((p) => Number.isInteger(numbers[p.key]) && numbers[p.key] >= 0);
  const submit = async (value: Split | null) => {
    if (await save(() => savePlan({ savings: plan.savings, investments: plan.investments, split: value }))) sheet.close();
  };
  return (
    <BottomSheet
      open={sheet.open}
      onOpenChange={(o) => !o && onClose()}
      title="How a salary is shared out"
      header={<h2 className="text-lg font-semibold tracking-tight">How a salary is shared out</h2>}
      footer={
        <div className="grid gap-2.5">
          <button type="button" disabled={!ok || saving} onClick={() => void submit(numbers)} className={MAIN}>
            Save
          </button>
          {plan.custom && (
            <button type="button" disabled={saving} onClick={() => void submit(null)} className={QUIET}>
              Use the recommended split
            </button>
          )}
        </div>
      }
    >
      <div className="grid grid-cols-2 gap-3">
        {PARTS.map((p) => (
          <Field key={p.key} label={`${p.label}, %`} htmlFor={`split-${p.key}`}>
            <input id={`split-${p.key}`} inputMode="numeric" value={split[p.key]} onChange={(e) => setSplit({ ...split, [p.key]: e.target.value })} className={INPUT} />
          </Field>
        ))}
      </div>
      <p role="status" className={cn("text-sm", ok ? "text-muted-foreground" : "text-destructive")}>
        {ok ? "Adds up to 100%." : `Adds up to ${Number.isFinite(total) ? total : "?"}%. It needs to be 100%.`}
      </p>
    </BottomSheet>
  );
}

// Trips shown before the rest wait for a tap.
const TRIPS = 3;

function Trips({ trips, onOpen }: { trips: Trip[]; onOpen: (s: Sheet) => void }) {
  const [all, setAll] = useState(false);
  return (
    <Group id="trips" title="Trips" icon={Luggage}>
      <Tiles>
        {(all ? trips : trips.slice(0, TRIPS)).map((t) => (
          <Tile key={t.id} label={`${day(t.start_date)} to ${day(t.end_date)}`} onClick={() => onOpen(t.id)} note={t.state !== "over" && t.left > 0 ? `${whole(t.left_day)} a day to use.` : `${whole(t.spent)} of ${whole(t.budget)}`}>
            <span className="mt-2 block truncate font-semibold">{t.name}</span>
            <span className={cn("block truncate font-mono text-sm tabular-nums", t.left < 0 ? "text-destructive" : "text-[var(--chart-2)]")}>{t.left < 0 ? `${whole(-t.left)} over` : `${whole(t.left)} left`}</span>
            <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
              <FillBar share={t.spent / t.budget} className={cn("rounded-full", t.left < 0 ? "bg-destructive" : "bg-primary")} />
            </span>
          </Tile>
        ))}
        <button
          type="button"
          onClick={() => onOpen("new-trip")}
          className="flex min-h-24 flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-primary/60 px-3 text-sm font-medium text-primary outline-none transition-[scale] active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Plus className="size-5" aria-hidden />
          New trip
          {trips.length === 0 && <span className="text-xs font-normal text-muted-foreground">Give a trip its own dates and budget.</span>}
        </button>
      </Tiles>
      {trips.length > TRIPS && !all && (
        <button type="button" onClick={() => setAll(true)} className="min-h-11 w-full text-sm font-medium text-primary">
          Show all {trips.length}
        </button>
      )}
    </Group>
  );
}

// How many expenses from outside the dates are offered for a trip.
const OUTSIDE = 40;

function TripSheet({ trip, onClose }: { trip?: Trip; onClose: () => void }) {
  const sheet = useSheetClose(onClose);
  const { save, saving } = useOutlookWrite();
  const { data: entries = [] } = useEntries("expense");
  const today = todayISODate();
  const [name, setName] = useState(trip?.name ?? "");
  const [start, setStart] = useState(trip?.start_date ?? today);
  const [end, setEnd] = useState(trip?.end_date ?? today);
  const [budget, setBudget] = useState(trip ? String(trip.budget) : "");
  const [more, setMore] = useState(false);
  const amount = amountOf(budget);
  const ok = name.trim() !== "" && start !== "" && end >= start && Number.isFinite(amount) && amount > 0;
  const input = { name: name.trim(), start_date: start, end_date: end, budget: amount };
  const submit = async () => {
    if (await save(() => (trip ? updateTrip(trip.id, input) : createTrip(input)))) sheet.close();
  };
  const listed = new Set(trip?.expenses.map((e) => e.id));
  const outside = entries.filter((e) => !listed.has(e.id) && e.status !== "skipped" && !e.queued && (e.date < start || e.date > end)).slice(0, OUTSIDE);
  const put = (id: string, included: boolean) => void save(() => setTripExpense(trip!.id, id, included));
  return (
    <BottomSheet
      open={sheet.open}
      onOpenChange={(o) => !o && onClose()}
      title={trip ? trip.name : "New trip"}
      header={<h2 className="text-lg font-semibold tracking-tight">{trip ? trip.name : "New trip"}</h2>}
      footer={
        <button type="button" disabled={!ok || saving} onClick={() => void submit()} className={cn(MAIN, "w-full")}>
          {trip ? "Save" : "Add trip"}
        </button>
      }
    >
      <Field label="Where to?" htmlFor="trip-name">
        <input id="trip-name" value={name} maxLength={80} placeholder="La Union" onChange={(e) => setName(e.target.value)} className={INPUT} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="From" htmlFor="trip-start">
          <input
            id="trip-start"
            type="date"
            value={start}
            onChange={(e) => {
              setStart(e.target.value);
              if (end < e.target.value) setEnd(e.target.value);
            }}
            className={INPUT}
          />
        </Field>
        <Field label="To" htmlFor="trip-end">
          <input id="trip-end" type="date" min={start} value={end} onChange={(e) => setEnd(e.target.value)} className={INPUT} />
        </Field>
      </div>
      <Field label="Budget, in pesos" htmlFor="trip-budget">
        <input id="trip-budget" inputMode="decimal" value={budget} placeholder="3000" onChange={(e) => setBudget(e.target.value)} className={INPUT} />
      </Field>
      {trip ? (
        <>
          <Field label="What counts" aside={<span className="font-mono text-sm tabular-nums">{whole(trip.spent)}</span>}>
            {trip.expenses.length === 0 && <p className="text-sm text-muted-foreground">Nothing spent on it yet.</p>}
            <ul className="divide-y divide-border">
              {trip.expenses.map((e) => (
                <Counted key={e.id} on={e.included} title={e.description} detail={day(e.date)} amount={e.amount} disabled={saving} onToggle={() => put(e.id, !e.included)} />
              ))}
              {more && outside.map((e) => <Counted key={e.id} on={false} title={e.description} detail={day(e.date)} amount={e.amountPHP ?? e.amount} disabled={saving} onToggle={() => put(e.id, true)} />)}
            </ul>
            {!more && outside.length > 0 && (
              <button type="button" onClick={() => setMore(true)} className="min-h-11 self-start text-sm font-medium text-primary">
                Add something paid on another day
              </button>
            )}
          </Field>
          <HoldToConfirm
            pending={saving}
            onConfirm={() => void save(() => deleteTrip(trip.id)).then((done) => done && sheet.close())}
            className="min-h-12 w-full rounded-xl border border-destructive/40 text-sm font-medium text-destructive"
          >
            Delete trip
          </HoldToConfirm>
        </>
      ) : (
        <p className="text-sm text-muted-foreground">Expenses on these days count toward it by themselves, bills aside.</p>
      )}
    </BottomSheet>
  );
}

function Counted({ on, title, detail, amount, disabled, onToggle }: { on: boolean; title: string; detail: string; amount: number; disabled: boolean; onToggle: () => void }) {
  return (
    <li>
      <button type="button" role="checkbox" aria-checked={on} disabled={disabled} onClick={onToggle} className={cn("flex min-h-12 w-full items-center gap-3 py-2 text-left", !on && "text-muted-foreground")}>
        <span className={cn("grid size-5 shrink-0 place-items-center rounded border", on ? "border-primary bg-primary text-primary-foreground" : "border-input")}>{on && <Check className="size-3.5" aria-hidden />}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm">{title || "(no description)"}</span>
          <span className="block text-xs text-muted-foreground">{detail}</span>
        </span>
        <span className="font-mono text-sm tabular-nums">{whole(amount)}</span>
      </button>
    </li>
  );
}

function OwedToYou({ people }: { people: Person[] }) {
  const [viewing, setViewing] = useState<string | null>(null);
  const total = people.reduce((n, p) => n + p.total, 0);
  return (
    <Group id="owed" title="Owed to you" icon={HandCoins} end={people.length > 0 && <span className="font-mono text-sm tabular-nums">{whole(total)}</span>}>
      {people.length === 0 ? (
        <p className="rounded-xl border border-border bg-card p-3.5 text-sm text-muted-foreground">Split a bill in an expense to track it here.</p>
      ) : (
        <ul className="divide-y divide-border rounded-xl border border-border bg-card pl-3.5 pr-1.5">
          {people.map((p) => (
            <Owes key={p.key} person={p} onView={setViewing} />
          ))}
        </ul>
      )}
      {viewing && <EntryViewer kind="expense" id={viewing} onClose={() => setViewing(null)} />}
    </Group>
  );
}

function Owes({ person: p, onView }: { person: Person; onView: (expense: string) => void }) {
  const [open, setOpen] = useState(false);
  const dismiss = useDismiss();
  const { showToast } = useToast();
  const remind = async () => {
    const text = owedText(p, whole, day);
    if (navigator.share) {
      // Closing the share sheet is a change of mind, not a failure.
      await navigator.share({ text }).catch(() => {});
      return;
    }
    await copyText(text);
    showToast("Message copied. Paste it to them.", "success");
  };
  return (
    <li className="py-1.5">
      <div className="flex items-center gap-1">
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex min-h-12 min-w-0 flex-1 items-center gap-3 text-left">
          <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-muted font-semibold uppercase max-[340px]:hidden">
            {[...p.name][0]}
          </span>
          <span className="min-w-0">
            <span className="block truncate font-medium">{p.name}</span>
            <span className="block truncate text-sm text-muted-foreground">
              {whole(p.total)}, since {day(p.since)}
            </span>
          </span>
        </button>
        <button type="button" onClick={() => void remind()} aria-label={`Remind ${p.name}`} className="flex min-h-11 items-center gap-1.5 rounded-lg border border-primary/60 px-3 text-sm font-medium text-primary active:bg-muted">
          <Share className="size-3.5" aria-hidden /> Remind
        </button>
        <button type="button" onClick={() => dismiss(p.key)} aria-label={`Hide ${p.name}`} className="grid size-11 place-items-center rounded-lg text-muted-foreground active:bg-muted">
          <X className="size-4" aria-hidden />
        </button>
      </div>
      {open && (
        <ul className="pr-2 pb-2">
          {p.items.map((i, n) => (
            <li key={`${i.expense_id}-${n}`}>
              <button type="button" onClick={() => onView(i.expense_id)} className="flex min-h-11 w-full items-center gap-3 text-left text-sm text-muted-foreground">
                <span className="min-w-0 flex-1 truncate">
                  {i.description}, {day(i.date)}
                </span>
                <span className="font-mono tabular-nums">{whole(i.amount)}</span>
                <ChevronRight className="size-4 shrink-0" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const LONG = ["Sundays", "Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays"];

function Habits({ o }: { o: Outlook }) {
  const { weekdays, categories, typical_month } = o.habits;
  const max = Math.max(...weekdays, 1);
  const top = weekdays.indexOf(Math.max(...weekdays));
  const changes = movers(categories);
  if (weekdays.length === 0) {
    return (
      <Group id="habits" title="Your habits" icon={TrendingUp}>
        <p className="rounded-xl border border-border bg-card p-3.5 text-sm text-muted-foreground">Record a month of spending to see your habits.</p>
      </Group>
    );
  }
  return (
    <Group id="habits" title="Your habits" icon={TrendingUp}>
      <Tiles>
        <Tile icon={CalendarClock} label="You spend most on" value={LONG[top]} note={`About ${whole(weekdays[top])} each.`} />
        {typical_month !== null && <Tile icon={CalendarRange} label="A typical month" value={whole(typical_month)} />}
      </Tiles>
      <div className="mt-2 flex h-32 gap-1.5 rounded-xl border border-border bg-card p-3.5 pb-2" role="img" aria-label={WEEKDAYS.map((d, i) => `${d} ${whole(weekdays[i])}`).join(", ")}>
        {weekdays.map((v, i) => (
          <span key={i} className="flex flex-1 flex-col justify-end">
            <span className="flex flex-1 items-end">
              <span className={cn("w-full rounded-t-sm", i === top ? "bg-primary" : "bg-muted-foreground/30")} style={{ height: `${(v / max) * 100}%` }} />
            </span>
            <span className="h-5 pt-1.5 text-center font-mono text-[10px] leading-none text-muted-foreground">{WEEKDAYS[i]}</span>
          </span>
        ))}
      </div>
      {changes.length > 0 && (
        <>
          <h3 className={cn("mt-4 mb-2", TILE_LABEL)}>Last 30 days against usual</h3>
          <Tiles>
            {changes.map((c) => (
              <Tile
                key={c.name}
                icon={c.change > 0 ? TrendingUp : TrendingDown}
                colour={c.change > 0 ? "var(--chart-4)" : "var(--chart-2)"}
                label={c.name}
                value={`${c.change > 0 ? "+" : "-"}${whole(Math.abs(c.change))}`}
                note={`${whole(c.last_30_days)}, usually ${whole(c.usual_30_days)}`}
              />
            ))}
          </Tiles>
        </>
      )}
    </Group>
  );
}
