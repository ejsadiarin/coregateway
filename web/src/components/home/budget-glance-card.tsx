import { Link } from 'react-router-dom';
import { Wallet } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Odometer } from '@/components/ui/odometer';
import { useOutlook } from '@/hooks/use-outlook';
import { todayISODate } from '@/lib/budget-period';
import { formatPeso } from '@/lib/format';
import { WaitingLine } from '@/components/budget/waiting-line';

export function BudgetGlanceCard({ className }: { className?: string }) {
  const today = todayISODate();
  const { data, isLoading } = useOutlook();
  const left = data?.today.left ?? 0;

  return (
    <Link to={`/dashboard/budget?period=day&date=${today}`} className="block">
      <Card
        data-testid="budget-glance-card"
        className={`transition-colors hover:border-primary/60 ${className ?? ''}`}
      >
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between gap-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Budget today</CardTitle>
            <Wallet className="h-4 w-4 text-primary" />
          </div>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="flex flex-wrap gap-4 animate-pulse">
              <div className="flex-1 space-y-2">
                <div className="h-3 w-20 rounded bg-muted" />
                <div className="h-7 w-32 rounded bg-muted" />
              </div>
              <div className="flex-1 space-y-2">
                <div className="h-3 w-20 rounded bg-muted" />
                <div className="h-7 w-32 rounded bg-muted" />
              </div>
            </div>
          ) : !data ? (
            <p className="text-sm text-muted-foreground">Budget unavailable · open Budget</p>
          ) : (
            // Side by side when both amounts fit, stacked when they don't: a
            // large amount can't wrap, and in fixed halves it spilled past the
            // card and Home scrolled sideways on a phone (coregateway#163).
            <div className="flex flex-wrap gap-4">
              <div className="flex-1">
                <p className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground font-mono">Money on hand</p>
                <p className={`text-2xl font-bold font-mono tabular-nums ${data.money.on_hand < 0 ? 'text-destructive' : ''}`}>
                  <Odometer value={data.money.on_hand} format={formatPeso} />
                </p>
              </div>
              <div className="flex-1">
                <p className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground font-mono">
                  {left < 0 ? 'Over today' : 'Left to spend today'}
                </p>
                <p className={`text-2xl font-bold font-mono tabular-nums ${left < 0 ? 'text-destructive' : ''}`}>
                  <Odometer value={Math.abs(left)} format={formatPeso} />
                </p>
                <p className="text-xs text-muted-foreground">{formatPeso(data.today.spent)} of {formatPeso(data.today.budget)} spent</p>
              </div>
            </div>
          )}
          <WaitingLine to={today} className="mt-3" />
        </CardContent>
      </Card>
    </Link>
  );
}
