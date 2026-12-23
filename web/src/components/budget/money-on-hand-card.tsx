import { CalendarClock, Hourglass, Wallet } from 'lucide-react';
import { Odometer } from '@/components/ui/odometer';
import { useCurrentTotalMoney } from '@/hooks/use-budget';
import { todayISODate } from '@/lib/budget-period';
import { formatPeso } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Tile } from './money-tiles';
import { WaitingLine } from './waiting-line';

// MoneyOnHandCard is what the owner has: a big tile over two small ones.
export function MoneyOnHandCard({ className }: { className?: string }) {
  const { data, isLoading, error } = useCurrentTotalMoney();
  const total = Number(data?.total_money ?? 0);
  return (
    <div className={cn('grid grid-cols-4 gap-3 xl:grid-cols-2', className)} data-testid="money-on-hand-card">
      {isLoading ? (
        <>
          <div className="col-span-2 h-28 animate-pulse rounded-xl bg-muted" />
          <div className="h-28 animate-pulse rounded-xl bg-muted" />
          <div className="h-28 animate-pulse rounded-xl bg-muted" />
        </>
      ) : error || !data ? (
        <Tile icon={Wallet} label="Money on hand" className="col-span-2" note="Couldn't load money on hand." />
      ) : (
        <>
          <Tile icon={Wallet} label="Money on hand" big bad={total < 0} className="col-span-2" value={<Odometer value={total} format={formatPeso} />}>
            <WaitingLine to={todayISODate()} className="mt-1" />
          </Tile>
          <Tile icon={CalendarClock} label="Planned" value={<Odometer value={Number(data.committed)} format={formatPeso} />} note="Dated after today." />
          <Tile
            icon={Hourglass}
            label="Lasts"
            value={data.runway_days === null ? '—' : `${data.runway_days} ${data.runway_days === 1 ? 'day' : 'days'}`}
            note={Number(data.average_daily_spend) > 0 ? `At ${formatPeso(data.average_daily_spend)} a day.` : 'No spending in the last 30 days'}
          />
        </>
      )}
    </div>
  );
}
