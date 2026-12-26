import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { Odometer } from '@/components/ui/odometer';
import { useOutlook } from '@/hooks/use-outlook';
import { todayISODate } from '@/lib/budget-period';
import { formatPeso } from '@/lib/format';
import { cn } from '@/lib/utils';
import { WaitingLine } from '@/components/budget/waiting-line';

// BudgetLine is the day's money on a wider screen's Home: one thin row, so
// the quests above it stay the first thing read (coregateway#253).
export function BudgetLine({ className }: { className?: string }) {
  const today = todayISODate();
  const { data, isLoading } = useOutlook();
  const left = data?.today.left ?? 0;

  return (
    <Link
      to={`/dashboard/budget?period=day&date=${today}`}
      data-testid="budget-line"
      className={cn(
        'flex min-h-12 flex-wrap items-center gap-x-8 gap-y-1 border-y border-border py-2 text-sm outline-none transition-colors hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring',
        className
      )}
    >
      {isLoading ? (
        <span className="h-4 w-64 animate-pulse rounded bg-muted" />
      ) : !data ? (
        <span className="text-muted-foreground">Budget unavailable · open Budget</span>
      ) : (
        <>
          <span>
            <span className={cn('font-medium tabular-nums', left < 0 && 'text-destructive')}>
              <Odometer value={Math.abs(left)} format={formatPeso} />
            </span>{' '}
            <span className="text-muted-foreground">
              {left < 0 ? 'over today' : 'left today'}, {formatPeso(data.today.spent)} of {formatPeso(data.today.budget)} spent
            </span>
          </span>
          <span>
            <span className={cn('font-medium tabular-nums', data.money.on_hand < 0 && 'text-destructive')}>
              <Odometer value={data.money.on_hand} format={formatPeso} />
            </span>{' '}
            <span className="text-muted-foreground">on hand</span>
          </span>
        </>
      )}
      <WaitingLine to={today} />
      <ChevronRight className="ml-auto h-4 w-4 text-muted-foreground" aria-hidden />
    </Link>
  );
}
