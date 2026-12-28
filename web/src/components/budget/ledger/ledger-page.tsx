import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { format, parseISO } from "date-fns";
import { ChevronDown, Plus } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useOutbox } from "@/contexts/outbox-context";
import { OutboxCount } from "@/pages/dashboard/feed/outbox-list";
import { recordsPath } from "@/lib/outbox-records";
import type { EditShows } from "@/lib/outbox-edits";
import { copyText } from "@/lib/feed";
import { formatPeso } from "@/lib/format";
import { pesoRate } from "@/lib/exchange";
import type { StaleReport } from "@/lib/rule-review";
import { EnterItem } from "@/components/ui/enter-item";
import { FillBar } from "@/components/ui/fill-bar";
import { SelectionPill } from "@/components/ui/selection-pill";
import { cn } from "@/lib/utils";
import { useTags } from "@/hooks/use-budget";
import { useExchangeRates } from "@/hooks/use-exchange-rates";
import { tagsOf, useEntries, useEntryTags, useKindCategories, useRules } from "@/hooks/use-ledger";
import { REIMBURSEMENT, byCategory, byMonth, counted, money, nextDue, phpTotal, signed, splitUpcoming, type Entry, type LedgerKind, type Rule } from "@/lib/ledger";
import {
  NO_FILTER,
  activeCount,
  byPrice,
  filterEntries,
  filterRules,
  forRules,
  sortRules,
  type EntrySort,
  type LedgerFilter,
  type RuleSort,
  type RuleView,
} from "@/lib/ledger-filter";
import type { Category } from "@/types/api";
import { categoryIcon, hueClasses } from "./chips";
import { EntryDetails } from "./entry-details";
import { EntryRow, type EntryRowProps } from "./entry-row";
import { EntrySheet, type SheetTarget } from "./entry-sheet";
import { ActiveFilters, FilterSheet, LedgerToolbar } from "./ledger-toolbar";
import { NewFromRules } from "./new-from-rules";
import { RecurringList } from "./recurring-list";
import { RuleSheet } from "./rule-sheet";
import { StaleReviewSheet } from "./stale-review-sheet";

// How much of the list is drawn at first, and how much each scroll to its
// end adds: months, or rows when it is sorted by price.
const MONTHS = 4;
const ROWS = 60;
const NO_ENTRIES: Entry[] = [];
const NO_RULES: Rule[] = [];

const ENTRY_SORTS: Record<EntrySort, string> = { newest: "Newest", oldest: "Oldest", highest: "Highest price", lowest: "Lowest price" };
const RULE_SORTS: Record<RuleSort, string> = { next: "Next due", highest: "Highest price", lowest: "Lowest price", name: "Name" };

type View = "timeline" | "recurring";

// LedgerPage is the Expenses page and the Incomes page (coregateway#263): a
// timeline of every entry, and the recurring ones as a list of their own.
// One row of search, filters and sort serves both.
export function LedgerPage({ kind }: { kind: LedgerKind }) {
  const entriesQ = useEntries(kind);
  const rulesQ = useRules(kind);
  const { data: categories = [] } = useKindCategories(kind);
  const { data: tags = [] } = useTags();
  const tagIds = useEntryTags(kind);
  const { data: series } = useExchangeRates();
  // This kind's records still in the Outbox queue (ADR-0009).
  const outbox = useOutbox();
  const queued = useMemo(
    () =>
      outbox.items.filter(
        (i) =>
          (i.kind === "record" && i.path === recordsPath(kind)) ||
          // A refused tag shows too, so it can be retried or dropped.
          (i.kind === "record-tag" && i.state === "refused" && i.path.startsWith(`${recordsPath(kind)}/`)),
      ),
    [outbox.items, kind],
  );

  const [params, setParams] = useSearchParams();
  const view: View = params.get("view") === "recurring" ? "recurring" : "timeline";
  const recurring = view === "recurring";
  const viewGroup = useId();
  const [filter, setFilter] = useState<LedgerFilter>(NO_FILTER);
  const [sort, setSort] = useState<EntrySort>("newest");
  const [ruleSort, setRuleSort] = useState<RuleSort>("next");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [sheet, setSheet] = useState<SheetTarget | null>(null);
  const [openEntry, setOpenEntry] = useState<string | null>(null);
  // Money on a phone links to an entry's rule here (coregateway#241).
  const linked = (useLocation().state as { rule?: string } | null)?.rule;
  const [openRule, setOpenRule] = useState<string | null>(linked ?? null);
  // stale is what the last rule save's schedule change did to its entries.
  const [stale, setStale] = useState<{ rule: Rule; report: StaleReport } | null>(null);
  const [closedMonths, setClosedMonths] = useState<Record<string, boolean>>({});
  const [pages, setPages] = useState(1);

  const entries = entriesQ.data ?? NO_ENTRIES;
  const entryById = useMemo(() => new Map(entries.map((e) => [e.id, e])), [entries]);
  const rules = rulesQ.data ?? NO_RULES;
  const categoryById = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const ruleById = useMemo(() => new Map(rules.map((r) => [r.id, r])), [rules]);

  // What each rule has made, and the date it makes the next one.
  const madeBy = useMemo(() => {
    const m = new Map<string, Entry[]>();
    for (const e of entries) {
      if (!e.ruleId) continue;
      const made = m.get(e.ruleId);
      if (made) made.push(e);
      else m.set(e.ruleId, [e]);
    }
    return m;
  }, [entries]);
  const nextOf = useMemo(() => {
    const m = new Map<string, string | undefined>();
    for (const r of rules) m.set(r.id, nextDue(r, new Set((madeBy.get(r.id) ?? []).map((e) => e.date))));
    return m;
  }, [rules, madeBy]);

  const narrowed = activeCount(recurring ? forRules(filter) : filter) > 0 || filter.query.trim() !== "";
  const { upcoming, past } = useMemo(() => {
    const names = (e: Entry) => ({
      category: e.categoryId ? categoryById.get(e.categoryId)?.name : undefined,
      tags: tagsOf(tagIds.get(e.id), tags),
      rule: e.ruleId ? ruleById.get(e.ruleId)?.description : undefined,
    });
    return splitUpcoming(filterEntries(entries, filter, names));
  }, [entries, filter, categoryById, ruleById, tagIds, tags]);
  const sofar = useMemo(() => splitUpcoming(entries).past, [entries]);
  const byDate = sort === "newest" || sort === "oldest";
  const months = useMemo(() => (byDate ? byMonth(past, sort === "oldest") : []), [past, sort, byDate]);
  const priced = useMemo(() => (sort === "highest" || sort === "lowest" ? byPrice(past, sort) : NO_ENTRIES), [past, sort]);

  const shownRules = useMemo(() => {
    const views: RuleView[] = rules.map((rule) => {
      const rate = pesoRate(rule.currency, series);
      return {
        rule,
        category: rule.categoryId ? categoryById.get(rule.categoryId)?.name : undefined,
        php: rate === undefined ? undefined : rule.amount * rate,
        next: nextOf.get(rule.id),
      };
    });
    return sortRules(filterRules(views, forRules(filter)), ruleSort);
  }, [rules, series, categoryById, nextOf, filter, ruleSort]);

  const noun = kind === "expense" ? "Expense" : "Income";
  const plural = kind === "expense" ? "Expenses" : "Incomes";
  const found = recurring ? shownRules.length : past.filter(counted).length;
  const nouns = recurring ? "recurring" : (found === 1 ? noun : plural).toLowerCase();
  const result = `${found} ${nouns}${recurring ? "" : ` · ${signed(kind, phpTotal(past))}`}`;

  const entry = openEntry ? entryById.get(openEntry) : undefined;
  const rule = openRule ? ruleById.get(openRule) : undefined;

  const rowProps = (e: Entry): EntryRowProps => ({
    entry: e,
    category: e.categoryId ? categoryById.get(e.categoryId) : undefined,
    tags: tagsOf(tagIds.get(e.id), tags),
    rule: e.ruleId ? ruleById.get(e.ruleId) : undefined,
    onOpen: () => setOpenEntry(e.id),
  });
  // The Recurring view sets only what a rule can answer to, and leaves the
  // timeline's other filters as they were unless everything is cleared.
  const changeFilter = (f: LedgerFilter) => {
    setFilter(recurring && f !== NO_FILTER ? { ...filter, query: f.query, categoryIds: f.categoryIds, min: f.min, max: f.max } : f);
    setPages(1);
  };
  const setView = (v: View) => setParams(v === "recurring" ? { view: v } : {}, { replace: true });
  const more = byDate ? months.length > pages * MONTHS : priced.length > pages * ROWS;

  return (
    <div className="press mx-auto flex w-full max-w-2xl flex-col pb-28 md:max-w-3xl md:px-2 lg:max-w-[1160px] lg:px-6 lg:pb-12">
      <header className="flex items-center justify-between gap-3 px-4 pt-4 pb-3 lg:px-1 lg:pt-6">
        <h1 className="text-2xl font-semibold tracking-tight">{plural}</h1>
        <div className="flex items-center gap-3">
          <nav aria-label="Budget lists" className="flex rounded-lg bg-muted p-[3px]">
            {(["expense", "income"] as const).map((k) => (
              <Link
                key={k}
                to={`/dashboard/budget/${k}s${recurring ? "?view=recurring" : ""}`}
                aria-current={k === kind ? "page" : undefined}
                className={cn(
                  "flex min-h-[38px] items-center rounded-md px-3 text-[13px] transition-colors md:min-h-[30px]",
                  k === kind ? "bg-background font-semibold text-foreground" : "font-medium text-muted-foreground hover:text-foreground",
                )}
              >
                {k === "expense" ? "Expenses" : "Incomes"}
              </Link>
            ))}
          </nav>
          <button
            type="button"
            onClick={() => setSheet({ mode: "new" })}
            className="hidden min-h-9 items-center gap-1.5 rounded-lg bg-primary px-3.5 text-sm font-semibold text-primary-foreground lg:flex"
          >
            <Plus className="h-4 w-4" aria-hidden />
            {noun}
          </button>
        </div>
      </header>
      {queued.length > 0 && (
        <div className="px-3 pb-2 lg:px-0">
          <OutboxCount
            items={queued}
            actions={{
              retry: (i) => void outbox.retry(i.key),
              discard: (i) => void outbox.discard(i.key),
              copy: (i) => {
                const record = (i.shows as EditShows | undefined)?.record;
                if (record) void copyText(`${record.description || ""} · ${formatPeso(record.amount, record.currency)}`);
              },
            }}
          />
        </div>
      )}

      <div role="radiogroup" aria-label="View" className="flex gap-5 border-b border-border px-4 lg:px-1">
        {(["timeline", "recurring"] as const).map((v) => (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={v === view}
            onClick={() => setView(v)}
            className={cn("relative min-h-11 text-sm transition-colors md:min-h-10", v === view ? "font-semibold" : "text-muted-foreground hover:text-foreground")}
          >
            {v === "timeline" ? "Timeline" : "Recurring"}
            {v === view && <SelectionPill group={viewGroup} className="inset-x-0 top-auto -bottom-px z-0 h-0.5 bg-primary" />}
          </button>
        ))}
      </div>

      <div className={cn(!recurring && "lg:grid lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start lg:gap-10")}>
        <div className="min-w-0 pt-1">
          {recurring ? (
            <LedgerToolbar label={`Search recurring ${plural.toLowerCase()}`} placeholder="Search recurring" filter={forRules(filter)} onFilter={changeFilter} onOpenFilters={() => setFiltersOpen(true)} sort={ruleSort} sorts={RULE_SORTS} onSort={setRuleSort} />
          ) : (
            <LedgerToolbar
              label={`Search ${plural.toLowerCase()}`}
              filter={filter}
              onFilter={changeFilter}
              onOpenFilters={() => setFiltersOpen(true)}
              sort={sort}
              sorts={ENTRY_SORTS}
              onSort={(s) => {
                setSort(s);
                setPages(1);
              }}
            />
          )}
          <ActiveFilters filter={recurring ? forRules(filter) : filter} onFilter={changeFilter} categories={categoryById} tags={tags} result={result} />

          {/* Recurring comes in from the right and the timeline from the left,
              as their tabs stand. */}
          <AnimatePresence initial={false}>
            <motion.div key={view} initial={{ opacity: 0, x: recurring ? 24 : -24 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}>
              {recurring ? (
                <RecurringList
                  kind={kind}
                  rules={shownRules}
                  all={rules.length}
                  filtered={narrowed}
                  loading={rulesQ.isLoading}
                  error={rulesQ.isError ? (rulesQ.error as Error).message : undefined}
                  categories={categoryById}
                  onOpen={setOpenRule}
                  onAdd={() => setSheet({ mode: "new", repeat: true })}
                />
              ) : (
                <>
                  {!narrowed && <NewFromRules kind={kind} entries={entries} rules={rules} row={(e) => <EntryRow {...rowProps(e)} />} />}
                  {upcoming.length > 0 && <UpcomingFold key={String(narrowed)} kind={kind} entries={upcoming} open={narrowed} row={(e) => <EntryRow {...rowProps(e)} dated />} />}

                  {entriesQ.isLoading && (
                    <div className="flex flex-col gap-2 px-4 pt-6">
                      {[0, 1, 2, 3, 4].map((i) => (
                        <div key={i} className="h-13 animate-pulse rounded-lg bg-muted/50" />
                      ))}
                    </div>
                  )}
                  {entriesQ.isError && (
                    <p role="alert" className="px-5 pt-6 text-sm text-destructive">
                      Couldn't load {plural.toLowerCase()}: {(entriesQ.error as Error).message}
                    </p>
                  )}
                  {!entriesQ.isLoading && !entriesQ.isError && past.length === 0 && !(narrowed && upcoming.length > 0) && (
                    <div className="flex flex-col items-center gap-3 px-5 pt-10 text-center text-sm text-balance text-muted-foreground">
                      <p>{narrowed ? "Nothing matches." : `No ${plural.toLowerCase()} yet.`}</p>
                      {narrowed && (
                        <button type="button" onClick={() => changeFilter(NO_FILTER)} className="min-h-11 rounded-lg border border-border px-4 font-medium text-foreground hover:bg-muted md:min-h-9">
                          Clear search and filters
                        </button>
                      )}
                    </div>
                  )}

                  {months.slice(0, pages * MONTHS).map((m) => {
                    const open = !closedMonths[m.key];
                    const name = format(parseISO(`${m.key}-01`), "MMMM yyyy");
                    return (
                      <section key={m.key} aria-label={name} className="pb-4">
                        <button
                          type="button"
                          aria-expanded={open}
                          onClick={() => setClosedMonths((c) => ({ ...c, [m.key]: open }))}
                          className="sticky top-15 z-10 flex min-h-11 w-full items-center justify-between gap-3 border-b border-border bg-background px-4 text-left md:top-13 lg:px-2"
                        >
                          <h2 className="flex items-center gap-1.5 text-base font-semibold tracking-tight">
                            {name}
                            <ChevronDown className={cn("h-3.5 w-3.5 text-muted-foreground transition-transform", !open && "-rotate-90")} aria-hidden />
                          </h2>
                          <span className="text-xs text-muted-foreground">
                            <span className="font-mono text-sm tabular-nums text-foreground">{signed(kind, m.total)}</span>
                            <span className="ml-2">
                              {m.count} {m.count === 1 ? "entry" : "entries"}
                            </span>
                          </span>
                        </button>
                        {open &&
                          m.days.map((d) => (
                            <DayRow key={d.date} date={d.date} total={d.entries.filter(counted).length > 1 ? signed(kind, d.total) : undefined}>
                              <AnimatePresence initial={false}>
                                {d.entries.map((e, i) => (
                                  <EnterItem key={e.id} index={i} layout>
                                    <EntryRow {...rowProps(e)} />
                                  </EnterItem>
                                ))}
                              </AnimatePresence>
                            </DayRow>
                          ))}
                      </section>
                    );
                  })}
                  {priced.length > 0 && (
                    <ul aria-label={ENTRY_SORTS[sort]} className="divide-y divide-border px-2 lg:px-0">
                      {priced.slice(0, pages * ROWS).map((e) => (
                        <li key={e.id}>
                          <EntryRow {...rowProps(e)} dated />
                        </li>
                      ))}
                    </ul>
                  )}
                  {more && <LoadMore key={pages} onMore={() => setPages((p) => p + 1)} />}
                </>
              )}
            </motion.div>
          </AnimatePresence>
        </div>

        {!recurring && (
          <aside aria-label="This month" className="sticky top-0 fade-end hidden max-h-[calc(100dvh-7rem)] overflow-y-auto pt-5 pb-6 lg:block">
            <MonthBreakdown
              kind={kind}
              entries={sofar}
              categoryById={categoryById}
              active={filter.categoryIds}
              onPick={(id) => changeFilter({ ...filter, categoryIds: filter.categoryIds.includes(id) ? filter.categoryIds.filter((c) => c !== id) : [...filter.categoryIds, id] })}
            />
          </aside>
        )}
      </div>

      {/* Portaled to <body>: the page wrapper animates with a transform, which makes
          `fixed` pin to the wrapper and drift with scroll instead of staying on screen. */}
      {createPortal(
        <button
          type="button"
          onClick={() => setSheet({ mode: "new" })}
          className={cn(
            "press-self fixed right-4 bottom-20 z-30 flex min-h-[52px] items-center gap-1.5 rounded-full bg-primary px-5 text-[15px] font-semibold text-primary-foreground shadow-lg md:right-8 md:bottom-8 lg:hidden",
            // Recurring has its own Add.
            recurring && "hidden",
          )}
        >
          <Plus className="h-[18px] w-[18px]" aria-hidden />
          {noun}
        </button>,
        document.body,
      )}

      <EntrySheet kind={kind} target={sheet} onClose={() => setSheet(null)} onStale={(rule, report) => setStale({ rule, report })} />

      {stale && <StaleReviewSheet rule={stale.rule} report={stale.report} entries={entryById} onClose={() => setStale(null)} />}

      {entry && (
        <EntryDetails
          entry={entry}
          category={entry.categoryId ? categoryById.get(entry.categoryId) : undefined}
          tags={tagsOf(tagIds.get(entry.id), tags)}
          rule={entry.ruleId ? ruleById.get(entry.ruleId) : undefined}
          onClose={() => setOpenEntry(null)}
          onEdit={() => {
            setOpenEntry(null);
            setSheet({ mode: "edit", entry });
          }}
          onOpenRule={(r) => {
            setOpenEntry(null);
            setOpenRule(r.id);
          }}
        />
      )}

      {rule && (
        <RuleSheet
          rule={rule}
          made={madeBy.get(rule.id) ?? []}
          next={nextOf.get(rule.id)}
          category={rule.categoryId ? categoryById.get(rule.categoryId) : undefined}
          onClose={() => setOpenRule(null)}
          onEdit={() => {
            setOpenRule(null);
            setSheet({ mode: "rule", rule });
          }}
          onOpenEntry={(e) => {
            setOpenRule(null);
            setOpenEntry(e.id);
          }}
          onStale={(r, report) => {
            setOpenRule(null);
            setStale({ rule: r, report });
          }}
        />
      )}

      {filtersOpen && (
        <FilterSheet
          filter={recurring ? forRules(filter) : filter}
          onFilter={changeFilter}
          categories={categories}
          tags={tags}
          recurring={recurring}
          result={`${found} ${nouns}`}
          onClose={() => setFiltersOpen(false)}
        />
      )}
    </div>
  );
}

// DayRow is one day of the timeline: the date on the left, staying in view
// while its entries scroll past, and the entries on the right.
function DayRow({ date, total, children }: { date: string; total?: string; children: ReactNode }) {
  const day = parseISO(date);
  return (
    <div role="group" aria-label={format(day, "EEEE, MMM d")} className="flex border-b border-border/60 px-2 last:border-b-0 lg:px-0">
      <div className="sticky top-[6.75rem] flex w-11 shrink-0 flex-col items-center self-start pt-2.5 pb-2 md:top-24 md:w-20">
        <span className="font-mono text-base leading-tight font-medium tabular-nums">{format(day, "d")}</span>
        <span className="text-[11px] text-muted-foreground">{format(day, "EEE")}</span>
        {total && (
          <span title="Total for the day" className="mt-1 hidden font-mono text-[11px] tabular-nums text-muted-foreground md:block">
            {total}
          </span>
        )}
      </div>
      <ul className="min-w-0 flex-1 py-1">{children}</ul>
    </div>
  );
}

// UpcomingFold is what is dated after today, in one line until opened.
function UpcomingFold({ kind, entries, open: startOpen, row }: { kind: LedgerKind; entries: Entry[]; open: boolean; row: (e: Entry) => ReactNode }) {
  const [open, setOpen] = useState(startOpen);
  return (
    <section aria-label="Upcoming" className="border-b border-border">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex min-h-11 w-full items-center justify-between gap-3 px-4 text-left text-sm lg:px-2">
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="font-medium">Upcoming</span>
          <ChevronDown className={cn("h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform", !open && "-rotate-90")} aria-hidden />
          {!open && (
            <span className="truncate text-xs text-muted-foreground">
              {entries[0].description}, {format(parseISO(entries[0].date), "MMM d")}
            </span>
          )}
        </span>
        <span className="shrink-0 text-xs text-muted-foreground">
          <span className="font-mono text-sm tabular-nums text-foreground">{signed(kind, phpTotal(entries))}</span>
          <span className="ml-2">{entries.length} to come</span>
        </span>
      </button>
      {open && (
        <ul className="px-2 pb-2 lg:px-0">
          {entries.map((e) => (
            <li key={e.id}>{row(e)}</li>
          ))}
        </ul>
      )}
    </section>
  );
}

// LoadMore adds the next stretch as the end of the list nears the screen;
// it is a button too, for a keyboard or a browser that doesn't scroll to it.
function LoadMore({ onMore }: { onMore: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  const latest = useRef(onMore);
  useEffect(() => {
    latest.current = onMore;
  });
  useEffect(() => {
    const seen = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && latest.current(), { rootMargin: "800px" });
    if (ref.current) seen.observe(ref.current);
    return () => seen.disconnect();
  }, []);
  return (
    <button ref={ref} type="button" onClick={onMore} className="min-h-11 w-full text-sm text-muted-foreground hover:text-foreground">
      Show more
    </button>
  );
}

// MonthBreakdown shows where this month's money went (or came from), by
// category; a tap filters the list to that category.
function MonthBreakdown({
  kind,
  entries,
  categoryById,
  active,
  onPick,
}: {
  kind: LedgerKind;
  entries: Entry[];
  categoryById: Map<string, Category>;
  active: string[];
  onPick: (id: string) => void;
}) {
  const month = format(new Date(), "yyyy-MM");
  const rows = useMemo(() => byCategory(entries, month), [entries, month]);
  if (rows.length === 0) return null;
  const total = rows.reduce((s, row) => s + row.total, 0);
  const max = rows[0].total;
  return (
    <section aria-labelledby="breakdown-h" className="flex flex-col gap-2.5">
      <div className="flex items-baseline justify-between">
        <h2 id="breakdown-h" className="text-[15px] font-semibold text-foreground/85">
          {format(new Date(), "MMMM")} by category
        </h2>
        <span className="font-mono text-[13px] text-muted-foreground">{signed(kind, total)}</span>
      </div>
      <ul className="flex flex-col gap-1 rounded-2xl border border-foreground/[0.08] bg-popover p-2">
        {rows.map(({ categoryId: id, total: amount }) => {
          const c = id ? categoryById.get(id) : undefined;
          const hue = hueClasses(c);
          const Icon = categoryIcon(c);
          return (
            <li key={id || "none"}>
              <button
                type="button"
                disabled={!id}
                onClick={() => id && onPick(id)}
                aria-pressed={!!id && active.includes(id)}
                className={cn("flex w-full flex-col gap-1.5 rounded-xl px-2 py-2 text-left transition-colors hover:bg-foreground/[0.04]", id && active.includes(id) && "bg-foreground/[0.06]")}
              >
                <span className="flex items-center gap-2 text-sm">
                  <Icon className={cn("h-4 w-4", hue.chip.split(" ").find((x) => x.startsWith("text-")))} aria-hidden />
                  <span className="flex-1 truncate">{c?.name ?? "No category"}</span>
                  <span className="font-mono text-[13px]">{money(amount)}</span>
                  <span className="w-9 text-right text-xs text-muted-foreground">{Math.round((amount / total) * 100)}%</span>
                </span>
                <span className="h-1.5 overflow-hidden rounded-full bg-foreground/[0.06]">
                  <FillBar share={Math.max(0.03, amount / max)} className={cn("rounded-full", hue.bar)} />
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {kind === "income" && entries.some((e) => e.categoryId === REIMBURSEMENT && counted(e) && e.date.startsWith(month)) && (
        <p className="text-xs text-muted-foreground">Money paid back isn't counted as income, here or in Money.</p>
      )}
    </section>
  );
}
