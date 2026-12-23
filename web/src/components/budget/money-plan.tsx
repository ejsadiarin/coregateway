import { useEffect, useState, type ReactNode } from "react";
import { format, parseISO } from "date-fns";
import { Check, ChevronRight, Pencil, Plus, Share, X } from "lucide-react";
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

const CAPS = "font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground";
const INPUT = "h-12 w-full rounded-lg border border-input bg-input-background px-3 text-base tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring dark:[color-scheme:dark]";
const MAIN = "flex min-h-12 items-center justify-center gap-2 rounded-xl bg-primary px-4 font-semibold text-primary-foreground transition-[opacity,scale] active:scale-[0.98] disabled:opacity-40";
const QUIET = "flex min-h-12 items-center justify-center gap-2 rounded-xl border border-border px-4 font-medium active:bg-muted disabled:opacity-40";

const whole = (n: number) => formatPeso(Math.round(n)).replace(/\.00$/, "");
const day = (d: string) => format(parseISO(d), "d MMM");
const amountOf = (s: string) => (s.trim() === "" ? NaN : Number(s.replace(/,/g, "")));
const valid = (n: number) => Number.isFinite(n) && n >= 0;

function Card({ id, title, action, children }: { id: string; title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section id={`money-${id}`} aria-label={title} className="scroll-mt-4 rounded-xl border border-border bg-card px-4 pt-1.5 pb-4">
      <div className="flex min-h-11 items-center justify-between gap-2">
        <h2 className={CAPS}>{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

const Small = ({ children, onClick, icon: Icon }: { children: ReactNode; onClick: () => void; icon: typeof Plus }) => (
  <button type="button" onClick={onClick} className="-mr-2 flex min-h-11 items-center gap-1.5 px-2 text-sm font-medium text-primary">
    <Icon className="size-3.5" aria-hidden /> {children}
  </button>
);

// MoneyPlan is Money's Plan view (coregateway#242): what the days ahead will
// likely cost, what is set aside and for what, trips, who owes what, and the
// habits it is all worked out from.
export function MoneyPlan() {
  const { data, isLoading } = useOutlook();
  const [params] = useSearchParams();
  const at = params.get("at");
  const ready = !!data;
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
  return (
    <div className="grid gap-3 lg:grid-cols-2 lg:items-start">
      <div className="grid min-w-0 gap-3">
        <Ahead o={data} />
        <Aside o={data} />
      </div>
      <div className="grid min-w-0 gap-3">
        <Trips trips={data.trips} />
        <OwedToYou people={data.owed} />
        <Habits o={data} />
      </div>
    </div>
  );
}

function Ahead({ o }: { o: Outlook }) {
  const { month, month_spent, month_ends, month_end_money, next_7_days, allowance_week } = o.forecast;
  return (
    <Card id="ahead" title="What's ahead">
      {month ? (
        <>
          <p className="text-3xl font-semibold tracking-tight tabular-nums">{whole(month.mid)}</p>
          <p className="mt-1 text-sm text-muted-foreground">
            likely spent this month, {whole(month_spent)} of it already
          </p>
          <RangeBar range={month} from={month_spent} />
        </>
      ) : (
        <p className="text-muted-foreground">A forecast needs about five weeks of spending to go by. {whole(month_spent)} spent this month so far.</p>
      )}
      <dl className="mt-3 divide-y divide-border border-t border-border text-sm">
        {next_7_days && (
          <Line label="Next 7 days">
            {whole(next_7_days.low)} to {whole(next_7_days.high)}
          </Line>
        )}
        {month_end_money && <Line label={`Left on ${day(month_ends)}, with no new money`}>{whole(month_end_money.mid)}</Line>}
        {allowance_week > 0 && <Line label="Allowance in a usual week">+{whole(allowance_week)}</Line>}
        {o.money.bills > 0 && <Line label="Bills in the next 30 days">{whole(o.money.bills)}</Line>}
        {o.money.lasts_days !== null && <Line label="Your money lasts about">{o.money.lasts_days} {o.money.lasts_days === 1 ? "day" : "days"}</Line>}
      </dl>
    </Card>
  );
}

const Line = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="flex min-h-11 items-center justify-between gap-4 py-2">
    <dt className="text-muted-foreground">{label}</dt>
    <dd className="text-right font-mono tabular-nums">{children}</dd>
  </div>
);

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
      <p className="mt-1.5 text-right font-mono text-[11px] tabular-nums text-muted-foreground">
        between {whole(range.low)} and {whole(range.high)}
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

function Aside({ o }: { o: Outlook }) {
  const { plan, habits } = o;
  const [open, setOpen] = useState<"balances" | "split" | null>(null);
  const cushion = plan.cushion_months;
  const goal = cushion === null ? null : cushion < 1 ? 1 : cushion < 3 ? 3 : 6;
  return (
    <Card id="plan" title="Set aside" action={<Small icon={Pencil} onClick={() => setOpen("balances")}>Balances</Small>}>
      {o.needs_plan ? (
        <p className="text-sm text-muted-foreground">
          Tell Core what is in your savings and investments. It is part of the {whole(o.money.on_hand)} on hand, and your daily budget will leave it alone.
        </p>
      ) : (
        <div className="grid grid-cols-3 gap-3">
          {[
            ["Savings", plan.savings],
            ["Investments", plan.investments],
            ["To spend", o.money.spendable],
          ].map(([label, n]) => (
            <div key={label} className="min-w-0">
              <p className="truncate text-xs text-muted-foreground">{label}</p>
              <p className={cn("truncate font-semibold tabular-nums", (n as number) < 0 && "text-destructive")}>{whole(n as number)}</p>
            </div>
          ))}
        </div>
      )}
      {goal !== null && habits.typical_month !== null && (
        <div className="mt-4">
          <div className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
            <FillBar share={cushion! / goal} className="rounded-full bg-[var(--chart-2)]" />
          </div>
          <p className="mt-2 text-sm text-muted-foreground">
            Your savings cover {cushion!.toFixed(1)} of a typical month ({whole(habits.typical_month)}).{" "}
            {cushion! < 6 ? `Next goal: ${goal} ${goal === 1 ? "month" : "months"}, ${whole(goal * habits.typical_month - plan.savings)} to go.` : "That is a full cushion."}
          </p>
        </div>
      )}
      <AnimatePresence initial={false}>
        {plan.salary && (
          <motion.div key={plan.salary.key} className="overflow-hidden" exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.25 }}>
            <SalaryCard salary={plan.salary} />
          </motion.div>
        )}
      </AnimatePresence>
      <div className="mt-4 border-t border-border pt-2">
        <div className="flex min-h-11 items-center justify-between">
          <h3 className="text-sm font-medium">How a salary is shared out</h3>
          <Small icon={Pencil} onClick={() => setOpen("split")}>Change</Small>
        </div>
        <SplitBar split={plan.split} />
        <p className="mt-2 text-sm text-muted-foreground">
          {plan.custom
            ? "Your own split."
            : cushion !== null && cushion >= 1
              ? "Recommended: your savings cover a month, so saving and investing now go half and half."
              : "Recommended: fill the emergency savings first, and invest a little to keep the habit. Once they cover a month, it moves to half and half."}
        </p>
      </div>
      {open === "balances" && <BalancesSheet plan={plan} onClose={() => setOpen(null)} />}
      {open === "split" && <SplitSheet plan={plan} onClose={() => setOpen(null)} />}
    </Card>
  );
}

function SplitBar({ split, amounts }: { split: Split; amounts?: Split }) {
  return (
    <>
      <div className="flex h-2 gap-0.5 overflow-hidden rounded-full" aria-hidden>
        {PARTS.map((p) => split[p.key] > 0 && <span key={p.key} style={{ flexGrow: split[p.key], background: p.colour }} />)}
      </div>
      <ul className="mt-2.5 grid grid-cols-2 gap-x-6 gap-y-1.5 text-sm">
        {PARTS.map((p) => (
          <li key={p.key} className="flex items-center gap-2">
            <span className="size-2 rounded-full" style={{ background: p.colour }} aria-hidden />
            <span className="flex-1 text-muted-foreground">{p.label}</span>
            <span className="font-mono tabular-nums">{amounts ? whole(amounts[p.key]) : `${split[p.key]}%`}</span>
          </li>
        ))}
      </ul>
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
    <div className="mt-4 rounded-lg border border-primary/40 p-3.5" role="group" aria-label="Salary to share out">
      <p className="font-medium">
        {whole(salary.amount)} salary, {day(salary.date)}
      </p>
      <div className="mt-3">
        <SplitBar split={salary} amounts={salary} />
      </div>
      <p className="mt-3 text-sm text-muted-foreground">Move these in your bank app, then mark it here. Everyday and fun stay as money to spend.</p>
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
      title="Balances set aside"
      header={<h2 className="text-lg font-semibold tracking-tight">Balances set aside</h2>}
      footer={
        <button type="button" disabled={!valid(s) || !valid(i) || saving} onClick={() => void submit()} className={cn(MAIN, "w-full")}>
          Save
        </button>
      }
    >
      <p className="text-sm text-muted-foreground">
        Only money Core already counts as on hand: it is taken off what you can spend. Update them when you move money in or out.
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

function Trips({ trips }: { trips: Trip[] }) {
  const [open, setOpen] = useState<string | "new" | null>(null);
  const trip = trips.find((t) => t.id === open);
  return (
    <Card id="trips" title="Trips" action={<Small icon={Plus} onClick={() => setOpen("new")}>Trip</Small>}>
      {trips.length === 0 ? (
        <p className="text-sm text-muted-foreground">Give a trip its own dates and budget. What you spend on it counts there, not against your usual week.</p>
      ) : (
        <ul className="divide-y divide-border">
          {trips.map((t) => (
            <li key={t.id}>
              <button type="button" onClick={() => setOpen(t.id)} className="flex w-full items-center gap-3 py-3 text-left">
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="truncate font-medium">{t.name}</span>
                    <span className={cn("shrink-0 font-mono text-sm tabular-nums", t.left < 0 && "text-destructive")}>{t.left < 0 ? `${whole(-t.left)} over` : `${whole(t.left)} left`}</span>
                  </span>
                  <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
                    <FillBar share={t.spent / t.budget} className={cn("rounded-full", t.left < 0 ? "bg-destructive" : "bg-primary")} />
                  </span>
                  <span className="mt-1.5 block text-sm text-muted-foreground">
                    {day(t.start_date)} to {day(t.end_date)}, {whole(t.spent)} of {whole(t.budget)}
                    {t.state === "over" ? `, ${whole(t.per_day)} a day` : t.left > 0 ? `, ${whole(t.left_day)} a day to use` : ""}
                  </span>
                </span>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      {(open === "new" || trip) && <TripSheet key={open} trip={trip} onClose={() => setOpen(null)} />}
    </Card>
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
        <p className="text-sm text-muted-foreground">Expenses on these days count toward it by themselves, bills aside. You can leave some out after.</p>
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
    <Card id="owed" title="Owed to you" action={people.length > 0 && <span className="font-mono text-sm tabular-nums">{whole(total)}</span>}>
      {people.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nobody owes you anything. Split a bill in an expense and it shows here until it is paid back.</p>
      ) : (
        <ul className="divide-y divide-border">
          {people.map((p) => (
            <Owes key={p.key} person={p} onView={setViewing} />
          ))}
        </ul>
      )}
      {viewing && <EntryViewer kind="expense" id={viewing} onClose={() => setViewing(null)} />}
    </Card>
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
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="min-h-12 min-w-0 flex-1 text-left">
          <span className="block truncate font-medium">{p.name}</span>
          <span className="block text-sm text-muted-foreground">
            {whole(p.total)}, since {day(p.since)}
          </span>
        </button>
        <button type="button" onClick={() => void remind()} aria-label={`Remind ${p.name}`} className="flex min-h-11 items-center gap-1.5 rounded-lg border border-border px-3 text-sm font-medium active:bg-muted">
          <Share className="size-3.5" aria-hidden /> Remind
        </button>
        <button type="button" onClick={() => dismiss(p.key)} aria-label={`Hide ${p.name}`} className="grid size-11 place-items-center rounded-lg text-muted-foreground active:bg-muted">
          <X className="size-4" aria-hidden />
        </button>
      </div>
      {open && (
        <ul className="pb-2">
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
      <Card id="habits" title="Your habits">
        <p className="text-sm text-muted-foreground">Your habits show here after about a month of spending.</p>
      </Card>
    );
  }
  return (
    <Card id="habits" title="Your habits">
      <p className="text-sm">
        You usually spend the most on <b className="font-semibold">{LONG[top]}</b>, about {whole(weekdays[top])}.
        {typical_month !== null && <> A typical month comes to {whole(typical_month)}.</>}
      </p>
      <div className="mt-4 flex h-24 gap-1.5" role="img" aria-label={WEEKDAYS.map((d, i) => `${d} ${whole(weekdays[i])}`).join(", ")}>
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
          <h3 className="mt-5 text-sm font-medium">Last 30 days beside your usual</h3>
          <ul className="mt-1 divide-y divide-border">
            {changes.map((c) => (
              <li key={c.name} className="flex min-h-12 items-center justify-between gap-4 py-2 text-sm">
                <span className="min-w-0">
                  <span className="inline-block first-letter:uppercase">{c.name}</span>
                  <span className="block text-xs text-muted-foreground">
                    {whole(c.last_30_days)}, usually {whole(c.usual_30_days)}
                  </span>
                </span>
                <span className={cn("shrink-0 font-mono tabular-nums", c.change > 0 ? "text-[var(--chart-4)]" : "text-[var(--chart-2)]")}>
                  {c.change > 0 ? "+" : "-"}
                  {whole(Math.abs(c.change))}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}
