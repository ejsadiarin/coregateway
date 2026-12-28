import { ArrowDownLeft, ArrowUpRight, PiggyBank, Receipt, Scale } from 'lucide-react';
import { Odometer } from '@/components/ui/odometer';
import { todayISODate } from '@/lib/budget-period';
import { formatPeso } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { Outlook } from '@/lib/outlook';
import type { PeriodBudgetResponse } from '@/types/api';
import { Tile } from './money-tiles';
import { WaitingLine } from './waiting-line';

interface PeriodBudgetCardProps {
  data?: PeriodBudgetResponse;
  isLoading: boolean;
  isPast: boolean;
  // For today or this week: what is left of it goes by the owner's usual
  // week, as on Home and on a phone (coregateway#282).
  outlook?: Outlook;
  className?: string;
}

const money = (n: string | number) => <Odometer value={Number(n)} format={formatPeso} />;

// PeriodBudgetCard is the chosen day, week or month: what is left of it in a
// big tile, and the four figures behind that beside it.
export function PeriodBudgetCard({ data, isLoading, isPast, outlook, className }: PeriodBudgetCardProps) {
  const grid = cn('grid grid-cols-4 grid-rows-2 gap-3', className);
  if (isLoading) {
    return (
      <div className={grid} data-testid="period-budget-card">
        <div className="col-span-2 row-span-2 min-h-56 animate-pulse rounded-xl bg-muted" />
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="animate-pulse rounded-xl bg-muted" />
        ))}
      </div>
    );
  }
  if (!data) {
    return (
      <div className={className} data-testid="period-budget-card">
        <Tile icon={Scale} label="Period budget" className="h-full" note="Couldn't load this period's budget." />
      </div>
    );
  }

  const projected = Number(data.projected_income);
  const usual = outlook?.today;
  const [left, spent, all] = !usual
    ? [Number(data.left), 0, 0]
    : data.period === 'day'
      ? [usual.left, usual.spent, usual.budget]
      : [usual.week_left, usual.week_spent, usual.week_budget];
  const when = data.period === 'day' ? 'today' : 'this week';
  const label = usual ? `${left < 0 ? 'Over' : 'Left'} ${when}` : left < 0 ? 'Over budget' : 'Left to spend';
  const future = data.start_date > todayISODate();
  const unit = data.period;
  const pace = isPast
    ? `${formatPeso(data.previous_spent_total)} the ${unit} before`
    : `${formatPeso(data.previous_spent_to_point)} ${unit === 'day' ? 'by this time yesterday' : `by the same point last ${unit}`}`;

  return (
    <div className={grid} data-testid="period-budget-card">
      <Tile icon={Scale} label={label} className="col-span-2 row-span-2 p-5">
        <span className={cn('mt-3 block truncate text-4xl font-semibold tracking-tight tabular-nums', left < 0 ? 'text-destructive' : 'text-[var(--chart-2)]')}>{money(usual ? Math.abs(left) : left)}</span>
        <span className="mt-1 text-sm text-muted-foreground">
          {usual ? `${formatPeso(spent)} of ${formatPeso(all)} spent, going by ${usual.basis === 'usual' ? 'your usual week' : 'what your money can carry'}. Bills and trips aside.` : 'Money in, less spending and bills.'}
        </span>
        <WaitingLine from={data.start_date} to={data.end_date} className="mt-2" />
        <span className="mt-auto pt-4 font-mono text-xs tabular-nums text-muted-foreground">Spent {pace}</span>
      </Tile>
      <Tile icon={ArrowDownLeft} colour="var(--chart-2)" label="Money in" value={money(data.funded)} note={projected > 0 && `${formatPeso(projected)} still to come.`} />
      <Tile icon={ArrowUpRight} colour="var(--destructive)" label="Money out" value={money(data.spent)} note={future && 'Not started.'} />
      <Tile icon={Receipt} label="Bills due" value={money(data.bills_still_due)} />
      {usual ? (
        <Tile icon={PiggyBank} label="Budget today" value={money(usual.budget)} note="What the week has left, shared over its days." />
      ) : (
        <Tile
          icon={PiggyBank}
          label="Safe a day"
          value={data.safe_to_spend_per_day === null ? 'n/a' : formatPeso(data.safe_to_spend_per_day)}
          note={data.safe_to_spend_per_day === null ? 'This is a past period.' : 'For the days left.'}
        />
      )}
    </div>
  );
}
