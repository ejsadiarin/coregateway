import { inWeekOrder, useWeekStart } from '@/lib/week-start';
import { useMemo, useState } from "react";
import { addDays, addMonths, endOfMonth, format, parseISO } from "date-fns";
import { BellRing, ChevronLeft, ChevronRight, Pin, Repeat } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { usePeriodBudget } from "@/hooks/use-budget";
import { useToday } from "@/hooks/use-today";
import { useEntries, useRules } from "@/hooks/use-ledger";
import { comingUp, monthDays, monthSummary, noteDaysFor, shortNet } from "@/lib/feed-rail";
import { feedKey, fetchNoteDays, notePreview } from "@/lib/feed";
import type { Note } from "@/types/feed";
import { fetchKanbanReminders, remindersKey } from "@/lib/kanban";
import { withDueDates, money, today, type Entry, type Rule } from "@/lib/ledger";
import { cn } from "@/lib/utils";

const NONE: never[] = [];

// withDates pairs each rule with the dates it falls on in the next seven
// days that it hasn't made an entry for yet.
const withDates = (rules: Rule[], entries: Entry[]) =>
  withDueDates(rules, entries, today(), format(addDays(new Date(), 6), "yyyy-MM-dd"));

const card = "rounded-2xl border border-border bg-card/60 p-4";

// FeedRail sits beside the Feed on a wide screen (#22): the pinned notes,
// each a way to that note in the Feed (#133), a calendar that moves the
// Feed to a day, what is coming up in the next seven days, and this
// month's budget. It supports the Feed; the Feed stays the page.
export function FeedRail({
  noteDays,
  onPickDay,
  pinned,
  onPickPinned,
}: {
  noteDays: Set<string>;
  onPickDay: (date: string) => void;
  pinned: Note[];
  onPickPinned: (note: Note) => void;
}) {
  const [month, setMonth] = useState(() => format(new Date(), "yyyy-MM"));
  const expenses = useEntries("expense").data ?? NONE;
  const incomes = useEntries("income").data ?? NONE;
  const expenseRules = useRules("expense").data ?? NONE;
  const incomeRules = useRules("income").data ?? NONE;
  const reminders = useQuery({ queryKey: remindersKey, queryFn: () => fetchKanbanReminders(), staleTime: 60000 }).data ?? NONE;
  const budget = usePeriodBudget("month", useToday()).data;
  // Every day this month with a note, from coreban; until it answers (or
  // if it is an older coreban without the route), the days the Feed has
  // loaded. Under feedKey, so a posted or archived note refreshes it.
  const monthDate = parseISO(`${month}-01`);
  const servedDays = useQuery({
    queryKey: [...feedKey, "days", month],
    queryFn: () => fetchNoteDays(`${month}-01`, format(endOfMonth(monthDate), "yyyy-MM-dd")),
    staleTime: 60000,
    retry: false,
  }).data;
  const dotDays = useMemo(() => noteDaysFor(servedDays, noteDays), [servedDays, noteDays]);

  const weekStart = useWeekStart();
  const cells = useMemo(
    () => monthDays(month, [...expenses, ...incomes], dotDays, today(), weekStart),
    [month, expenses, incomes, dotDays, weekStart],
  );
  const coming = useMemo(
    () => comingUp(reminders, [...withDates(expenseRules, expenses), ...withDates(incomeRules, incomes)], new Date()),
    [reminders, expenseRules, incomeRules, expenses, incomes],
  );
  const summary = budget ? monthSummary(budget) : undefined;

  return (
    <aside aria-label="Feed side panel" className="hidden min-w-[300px] max-w-[420px] flex-1 flex-col gap-4 overflow-y-auto py-6 lg:flex">
      <section aria-labelledby="rail-pin-h" className={cn(card, "flex flex-col gap-2")}>
        <h2 id="rail-pin-h" className="flex items-center gap-2 text-[15px] font-semibold">
          <Pin className="h-4 w-4 rotate-45 text-muted-foreground" aria-hidden />
          Pinned
          {pinned.length > 0 && <span className="font-normal text-muted-foreground">· {pinned.length}</span>}
        </h2>
        {pinned.length === 0 ? (
          <p className="text-sm text-muted-foreground">Pin a note from its menu to keep it here.</p>
        ) : (
          <ul className="-mx-2 flex max-h-72 flex-col overflow-y-auto">
            {pinned.map((n) => (
              <li key={n.id}>
                <button
                  type="button"
                  onClick={() => onPickPinned(n)}
                  className="flex min-h-11 w-full items-center gap-3 rounded-lg px-2 text-left hover:bg-foreground/5"
                >
                  <span className="min-w-0 flex-1 truncate text-sm">{notePreview(n, new Date().getFullYear()) || "(no text)"}</span>
                  <span className="shrink-0 font-mono text-xs text-muted-foreground">{format(parseISO(n.posted_at), "MMM d")}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="rail-cal-h" className={card}>
        <div className="mb-3 flex items-center justify-between">
          <button
            type="button"
            aria-label="Previous month"
            onClick={() => setMonth(format(addMonths(monthDate, -1), "yyyy-MM"))}
            className="grid h-9 w-9 place-items-center rounded-lg border border-border hover:bg-foreground/5"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden />
          </button>
          <h2 id="rail-cal-h" className="text-[15px] font-semibold">
            {format(monthDate, "MMMM yyyy")}
          </h2>
          <button
            type="button"
            aria-label="Next month"
            onClick={() => setMonth(format(addMonths(monthDate, 1), "yyyy-MM"))}
            className="grid h-9 w-9 place-items-center rounded-lg border border-border hover:bg-foreground/5"
          >
            <ChevronRight className="h-4 w-4" aria-hidden />
          </button>
        </div>
        <div className="mb-1 grid grid-cols-7 text-center font-mono text-[11px] text-muted-foreground" aria-hidden>
          {inWeekOrder(["S", "M", "T", "W", "T", "F", "S"], weekStart).map((d, i) => (
            <span key={i}>{d}</span>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-0.5">
          {cells.map((c, i) =>
            c ? (
              <button
                key={c.date}
                type="button"
                onClick={() => onPickDay(c.date)}
                aria-label={`${format(parseISO(c.date), "EEEE, MMMM d")}${c.net !== undefined ? `, net ${shortNet(c.net)}` : ""}`}
                className={cn(
                  "flex min-h-11 flex-col items-center justify-center gap-px rounded-lg border border-transparent hover:bg-foreground/5",
                  c.today && "border-primary",
                  c.future && "text-muted-foreground/60",
                )}
              >
                <span className="text-[13px] leading-none">{c.day}</span>
                {c.net !== undefined ? (
                  <span className={cn("font-mono text-[9.5px] leading-none", c.net > 0 ? "text-emerald-400" : "text-muted-foreground")}>
                    {shortNet(c.net)}
                  </span>
                ) : (
                  c.dot && <span className="h-1 w-1 rounded-full bg-muted-foreground" aria-hidden />
                )}
              </button>
            ) : (
              <span key={`blank-${i}`} aria-hidden />
            ),
          )}
        </div>
      </section>

      <section aria-labelledby="rail-up-h" className={cn(card, "flex flex-col gap-2")}>
        <h2 id="rail-up-h" className="text-[15px] font-semibold">
          Next 7 days <span className="font-normal text-muted-foreground">· reminders and bills</span>
        </h2>
        {coming.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing in the next seven days.</p>
        ) : (
          <ul className="flex flex-col">
            {coming.map((c) => (
              <li key={c.key} className="flex min-h-12 items-center gap-3 border-b border-border last:border-b-0">
                <span className="w-14 shrink-0 font-mono text-xs text-[#e8795c]">{format(parseISO(c.date), "EEE d")}</span>
                {c.kind === "reminder" ? (
                  <BellRing className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-label="Reminder" />
                ) : (
                  <Repeat className="h-3.5 w-3.5 shrink-0 text-[#f4a084]" aria-label="Rule entry" />
                )}
                <span className="min-w-0 flex-1 truncate text-sm">
                  {c.title}
                  {c.time && <span className="text-muted-foreground"> · {c.time}</span>}
                  {c.count !== undefined && c.count > 1 && <span className="text-muted-foreground"> · ×{c.count}</span>}
                </span>
                {c.amount !== undefined && (
                  <span className={cn("shrink-0 font-mono text-[13px]", c.ruleKind === "income" && "text-emerald-400")}>
                    {c.ruleKind === "income" ? "+" : "−"}
                    {money(c.amount, c.currency)}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {summary && (
        <section aria-labelledby="rail-month-h" className={cn(card, "flex flex-col gap-3")}>
          <h2 id="rail-month-h" className="text-[15px] font-semibold">
            This month
          </h2>
          <div className="grid grid-cols-3 gap-2">
            <div className="flex flex-col gap-1">
              <span className="text-xs text-muted-foreground">Spent</span>
              <span className="font-mono text-[15px]">{money(summary.spent)}</span>
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-xs text-muted-foreground">Money in</span>
              <span className="font-mono text-[15px] text-emerald-400">{money(summary.received)}</span>
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-xs text-muted-foreground">Left</span>
              <span className={cn("font-mono text-[15px]", summary.left < 0 ? "text-destructive" : "text-[#f4a084]")}>{money(summary.left)}</span>
            </div>
          </div>
          {summary.bills > 0 && <p className="text-xs text-muted-foreground">After {money(summary.bills)} in bills still due.</p>}
          {summary.pct !== undefined && (
            <>
              <div className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
                <div className="h-full bg-primary" style={{ width: `${summary.pct}%` }} />
              </div>
              <p className="text-xs text-muted-foreground">{summary.pct}% of this month's income spent</p>
            </>
          )}
        </section>
      )}
    </aside>
  );
}
