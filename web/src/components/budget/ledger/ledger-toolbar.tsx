import { useEffect, useRef, useState } from "react";
import { ArrowUpDown, ListFilter, Search, X } from "lucide-react";
import { BottomSheet, Field, Pill, Segmented, SheetColumns } from "./bottom-sheet";
import { categoryIcon, hueClasses } from "./chips";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Kbd } from "@/components/ui/kbd";
import { parseAmount } from "@/lib/exchange";
import { NO_FILTER, activeCount, datePresets, datesLabel, priceLabel, type LedgerFilter, type Source } from "@/lib/ledger-filter";
import { cn } from "@/lib/utils";
import type { Category, Tag } from "@/types/api";

const CONTROL =
  "inline-flex h-11 shrink-0 items-center gap-1.5 rounded-lg border border-border px-3 text-[13px] font-medium outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring md:h-9";

const SOURCES: Record<Source, string> = { all: "All", rule: "Recurring", hand: "One-off" };

// LedgerToolbar is the one row that finds things: search, filters, sort.
export function LedgerToolbar<S extends string>({
  label,
  placeholder = label,
  filter,
  onFilter,
  onOpenFilters,
  sort,
  sorts,
  onSort,
}: {
  label: string;
  placeholder?: string;
  filter: LedgerFilter;
  onFilter: (f: LedgerFilter) => void;
  onOpenFilters: () => void;
  sort: S;
  sorts: Record<S, string>;
  onSort: (s: S) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      if ((e.target as HTMLElement | null)?.closest("input, textarea, select, [contenteditable=true], [role=menu]")) return;
      if (document.querySelector("[role=dialog], [role=alertdialog]")) return;
      e.preventDefault();
      input.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const on = activeCount(filter);
  return (
    <div role="search" className="sticky top-0 z-20 flex h-15 items-center gap-2 bg-background px-4 md:h-13 lg:px-1">
      <label className="relative flex min-w-0 flex-1 items-center">
        <span className="sr-only">{label}</span>
        <Search className="pointer-events-none absolute left-3 h-4 w-4 text-muted-foreground" aria-hidden />
        <input
          ref={input}
          type="search"
          value={filter.query}
          onChange={(e) => onFilter({ ...filter, query: e.target.value })}
          onKeyDown={(e) => {
            if (e.key !== "Escape") return;
            onFilter({ ...filter, query: "" });
            e.currentTarget.blur();
          }}
          placeholder={placeholder}
          className="h-11 w-full rounded-lg border border-border bg-muted/30 pl-9 pr-9 text-base outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring md:h-9 md:text-[13px] [&::-webkit-search-cancel-button]:hidden"
        />
        {filter.query ? (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => {
              onFilter({ ...filter, query: "" });
              input.current?.focus();
            }}
            className="absolute right-0 grid h-11 w-10 place-items-center text-muted-foreground hover:text-foreground md:h-9 md:w-9"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        ) : (
          <Kbd className="pointer-events-none absolute right-2">/</Kbd>
        )}
      </label>
      <button type="button" onClick={onOpenFilters} aria-label={on ? `Filter, ${on} on` : "Filter"} className={cn(CONTROL, on > 0 && "border-primary/60")}>
        <ListFilter className="h-4 w-4" aria-hidden />
        <span className="hidden sm:inline">Filter</span>
        {on > 0 && <span className="font-mono text-xs text-primary">{on}</span>}
      </button>
      <DropdownMenu>
        <DropdownMenuTrigger aria-label={`Sort: ${sorts[sort]}`} className={CONTROL}>
          <ArrowUpDown className="h-4 w-4" aria-hidden />
          <span className="hidden sm:inline">{sorts[sort]}</span>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuRadioGroup value={sort} onValueChange={(s) => onSort(s as S)}>
            {(Object.keys(sorts) as S[]).map((s) => (
              <DropdownMenuRadioItem key={s} value={s} className="min-h-11 md:min-h-8">
                {sorts[s]}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

// ActiveFilters names each filter that is on; a tap takes it off. result says
// what is left.
export function ActiveFilters({
  filter,
  onFilter,
  categories,
  tags,
  result,
}: {
  filter: LedgerFilter;
  onFilter: (f: LedgerFilter) => void;
  categories: Map<string, Category>;
  tags: Tag[];
  result: string;
}) {
  if (activeCount(filter) === 0 && !filter.query.trim()) return null;
  const chips: { key: string; label: string; without: Partial<LedgerFilter> }[] = [];
  if (filter.source !== "all") chips.push({ key: "source", label: SOURCES[filter.source], without: { source: "all" } });
  if (filter.min !== undefined || filter.max !== undefined) {
    chips.push({ key: "price", label: priceLabel(filter.min, filter.max), without: { min: undefined, max: undefined } });
  }
  if (filter.from || filter.to) chips.push({ key: "dates", label: datesLabel(filter.from, filter.to), without: { from: undefined, to: undefined } });
  for (const id of filter.categoryIds) {
    chips.push({ key: id, label: categories.get(id)?.name ?? "Category", without: { categoryIds: filter.categoryIds.filter((c) => c !== id) } });
  }
  for (const id of filter.tagIds) {
    chips.push({ key: id, label: `#${tags.find((t) => t.id === id)?.name ?? "tag"}`, without: { tagIds: filter.tagIds.filter((t) => t !== id) } });
  }
  return (
    <div className="flex flex-wrap items-center gap-1.5 px-4 pb-2 lg:px-1">
      <p role="status" className="mr-1 font-mono text-xs tabular-nums text-muted-foreground">
        {result}
      </p>
      {chips.map((c) => (
        <button
          key={c.key}
          type="button"
          aria-label={`Remove filter: ${c.label}`}
          onClick={() => onFilter({ ...filter, ...c.without })}
          className="inline-flex h-9 items-center gap-1 rounded-full border border-border bg-muted/40 pl-3 pr-2 text-xs hover:bg-muted md:h-7"
        >
          {c.label}
          <X className="h-3 w-3 text-muted-foreground" aria-hidden />
        </button>
      ))}
      <button type="button" onClick={() => onFilter(NO_FILTER)} className="h-9 rounded-full px-2 text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline md:h-7">
        Clear all
      </button>
    </div>
  );
}

const PRICES: { min?: number; max?: number }[] = [{ max: 100 }, { min: 100, max: 500 }, { min: 500, max: 1000 }, { min: 1000, max: 5000 }, { min: 5000 }];

const toggled = (ids: string[], id: string) => (ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id]);

// FilterSheet holds every filter. Each applies as it is set; the button only
// closes. recurring leaves out what a rule has no answer to.
export function FilterSheet({
  filter,
  onFilter,
  categories,
  tags,
  recurring,
  result,
  onClose,
}: {
  filter: LedgerFilter;
  onFilter: (f: LedgerFilter) => void;
  categories: Category[];
  tags: Tag[];
  recurring: boolean;
  result: string;
  onClose: () => void;
}) {
  const set = (change: Partial<LedgerFilter>) => onFilter({ ...filter, ...change });
  const presets = datePresets();
  return (
    <BottomSheet
      open
      onOpenChange={(o) => !o && onClose()}
      title="Filters"
      wide="desktop"
      className="lg:w-[min(900px,calc(100vw-4rem))]"
      header={
        <div className="flex min-h-9 items-center justify-between gap-3">
          <p className="text-base font-semibold">Filters</p>
          {activeCount(filter) > 0 && (
            <button type="button" onClick={() => onFilter({ ...NO_FILTER, query: filter.query })} className="min-h-9 px-2 text-sm text-muted-foreground hover:text-foreground">
              Reset
            </button>
          )}
        </div>
      }
      footer={
        <button type="button" onClick={onClose} className="block min-h-11 w-full rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground">
          Show {result}
        </button>
      }
    >
      <SheetColumns
        left={
          <>
            <Field label="Price, in pesos">
              <div className="flex items-center gap-2">
                <PriceInput label="Lowest price" placeholder="No minimum" value={filter.min} onChange={(min) => set({ min })} />
                <span className="text-muted-foreground" aria-hidden>
                  –
                </span>
                <PriceInput label="Highest price" placeholder="No maximum" value={filter.max} onChange={(max) => set({ max })} />
              </div>
              <div className="flex flex-wrap gap-2">
                {PRICES.map((p) => {
                  const on = p.min === filter.min && p.max === filter.max;
                  return (
                    <Pill key={priceLabel(p.min, p.max)} on={on} onClick={() => set(on ? { min: undefined, max: undefined } : { min: p.min, max: p.max })}>
                      {priceLabel(p.min, p.max)}
                    </Pill>
                  );
                })}
              </div>
            </Field>

            {!recurring && (
              <>
                <Field label="Recurring or not">
                  <Segmented label="Recurring or not" options={["all", "rule", "hand"] as const} labels={SOURCES} value={filter.source} onChange={(source) => set({ source })} />
                </Field>
                <Field label="Dates">
                  <div className="flex flex-wrap gap-2">
                    {presets.map((p) => {
                      const on = p.from === filter.from && p.to === filter.to;
                      return (
                        <Pill key={p.label} on={on} onClick={() => set(on ? { from: undefined, to: undefined } : { from: p.from, to: p.to })}>
                          {p.label}
                        </Pill>
                      );
                    })}
                  </div>
                  <div className="flex items-center gap-2">
                    <DateInput label="From" value={filter.from} max={filter.to} onChange={(from) => set({ from })} />
                    <span className="text-muted-foreground" aria-hidden>
                      –
                    </span>
                    <DateInput label="To" value={filter.to} min={filter.from} onChange={(to) => set({ to })} />
                  </div>
                </Field>
              </>
            )}

          </>
        }
        right={
          <>
            {categories.length > 0 && (
              <Field label="Categories">
                <div className="flex flex-wrap gap-2">
                  {categories.map((c) => {
                    const Icon = categoryIcon(c);
                    const on = filter.categoryIds.includes(c.id);
                    return (
                      <button
                        key={c.id}
                        type="button"
                        aria-pressed={on}
                        onClick={() => set({ categoryIds: toggled(filter.categoryIds, c.id) })}
                        className={cn("inline-flex h-[34px] items-center gap-1.5 rounded-full px-3 text-[13px] font-medium", hueClasses(c).chip, on && cn("ring-2", hueClasses(c).ring))}
                      >
                        <Icon className="h-3.5 w-3.5" aria-hidden />
                        {c.name}
                      </button>
                    );
                  })}
                </div>
              </Field>
            )}

            {!recurring && tags.length > 0 && (
              <Field label="Tags">
                <div className="flex flex-wrap gap-1.5">
                  {tags.map((t) => (
                    <Pill key={t.id} on={filter.tagIds.includes(t.id)} onClick={() => set({ tagIds: toggled(filter.tagIds, t.id) })} className="px-2.5 text-xs">
                      #{t.name}
                    </Pill>
                  ))}
                </div>
              </Field>
            )}
          </>
        }
      />
    </BottomSheet>
  );
}

const FIELD = "h-11 w-full min-w-0 rounded-lg border border-border bg-muted/30 px-3 text-base outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring md:text-sm";

// PriceInput keeps what is typed, so "1," or "0." isn't rewritten under the
// caret, and follows the value when something else sets it.
function PriceInput({ label, placeholder, value, onChange }: { label: string; placeholder: string; value?: number; onChange: (v?: number) => void }) {
  const [text, setText] = useState(value === undefined ? "" : String(value));
  const typed = parseAmount(text) ?? undefined;
  if (typed !== value) setText(value === undefined ? "" : String(value));
  return (
    <input
      aria-label={label}
      inputMode="decimal"
      autoComplete="off"
      placeholder={placeholder}
      value={text}
      onChange={(e) => {
        const next = e.target.value.replace(/[^\d.,]/g, "");
        if (next !== "" && parseAmount(next) === null) return;
        setText(next);
        onChange(parseAmount(next) ?? undefined);
      }}
      className={cn(FIELD, "font-mono")}
    />
  );
}

function DateInput({ label, value, min, max, onChange }: { label: string; value?: string; min?: string; max?: string; onChange: (v?: string) => void }) {
  return <input type="date" aria-label={label} value={value ?? ""} min={min} max={max} onChange={(e) => onChange(e.target.value || undefined)} className={cn(FIELD, "[color-scheme:dark] in-data-[theme=paper]:[color-scheme:light]")} />;
}
