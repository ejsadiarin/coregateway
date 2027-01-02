import { InPesos } from "@/components/budget/in-pesos";
import { pesoRate } from "@/lib/exchange";
import { useExchangeRates } from "@/hooks/use-exchange-rates";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { format, parseISO } from "date-fns";
import { addDays } from "@/lib/daily";
import { CalendarDays, Check, Clock, Plus, Repeat, Tags, Users, X } from "lucide-react";
import { BottomSheet, Field, Pill, Segmented } from "./bottom-sheet";
import { useSheetClose } from "./use-sheet-close";
import { categoryIcon, hueClasses } from "./chips";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { digitKeys } from "@/lib/motion";
import { SelectionPill } from "@/components/ui/selection-pill";
import { cn } from "@/lib/utils";
import { useToast } from "@/components/ui/toast";
import { isRateUnavailableError, isUnknownCategoryError, isUnsupportedCurrencyError } from "@/lib/api";
import { PICK_ANOTHER_CATEGORY } from "@/lib/category-error";
import { RATE_UNAVAILABLE, UNSUPPORTED_CURRENCY } from "@/lib/rate-error";
import { GuestBlockedError, useTags } from "@/hooks/use-budget";
import {
  ruleInput,
  useEntries,
  useEntryTags,
  useKindCategories,
  useSaveEntry,
  useSaveRule,
  tagsOf,
  type TagPick,
} from "@/hooks/use-ledger";
import { useUserTimezone } from "@/hooks/use-user-timezone";
import { useOutbox } from "@/contexts/outbox-context";
import type { Expense, Income } from "@/types/api";
import { clockLabel } from "@/lib/format";
import {
  cadencePhrase,
  clockOf,
  money,
  recents as recentsOf,
  signed,
  today,
  usualPriority,
  type Cadence,
  type Entry,
  type LedgerKind,
  type Priority,
  type Rule,
  type Share,
  type ShareInput,
} from "@/lib/ledger";
import { keepRate, ownAmounts, ownConversionOf, type OwnDraft } from "@/lib/own-rate";
import { staleReport, type StaleReport } from "@/lib/rule-review";
import { newId } from "@/lib/new-id";

export type SheetTarget = { mode: "new"; repeat?: boolean } | { mode: "edit"; entry: Entry } | { mode: "rule"; rule: Rule };

const CADENCES = ["daily", "weekly", "monthly", "yearly"] as const;
const PRIORITIES = ["need", "want", "savings"] as const;
const CURRENCIES = ["PHP", "USD", "JPY", "EUR"];
// The Expense/Income switch's fill, as values motion can blend between.
const KIND_FILL = { expense: "var(--primary)", income: "var(--color-emerald-400)" } as const;

const yesterday = () => addDays(today(), -1);
const longDate = (d: string) => format(parseISO(d), "EEE, MMM d");

// ShareRow is a share being edited: a saved one keeps its paid state and id.
type ShareRow = ShareInput & { paid?: boolean };

// EntrySheet adds an entry or a rule, or edits one. A new entry can be an
// expense or an income; turning Repeat on makes it a rule instead.
// The Feed opens the same sheet: a new entry from what was typed in the
// composer (it posts the entry's note itself, so no Repeat there), or an
// entry its note links to.
export interface FeedOptions {
  prefill?: string;
  // noteId is the note a new entry's capture queued for it, when it was
  // queued (ADR-0009); without it, the Feed posts the note itself.
  onSaved: (record: Expense | Income, kind: LedgerKind, created: boolean, noteId?: string) => void | Promise<void>;
}

export function EntrySheet({
  kind: pageKind,
  target,
  onClose,
  feed,
  onStale,
}: {
  kind: LedgerKind;
  target: SheetTarget | null;
  onClose: () => void;
  feed?: FeedOptions;
  // onStale hears what a rule edit's schedule change did to the rule's
  // entries, when it did anything.
  onStale?: (rule: Rule, report: StaleReport) => void;
}) {
  return (
    // A fresh form for each opening.
    target && <EntryForm key={JSON.stringify(target)} pageKind={pageKind} target={target} onClose={onClose} feed={feed} onStale={onStale} />
  );
}

function EntryForm({
  pageKind,
  target,
  onClose,
  feed,
  onStale,
}: {
  pageKind: LedgerKind;
  target: SheetTarget;
  onClose: () => void;
  feed?: FeedOptions;
  onStale?: (rule: Rule, report: StaleReport) => void;
}) {
  const sheet = useSheetClose(onClose);
  const kindGroup = useId();
  const entry = target.mode === "edit" ? target.entry : undefined;
  const rule = target.mode === "rule" ? target.rule : undefined;
  const from = entry ?? rule;

  const [kind, setKind] = useState<LedgerKind>(from?.kind ?? pageKind);
  const [amount, setAmount] = useState(from ? String(from.amount) : "");
  // Each typed character's key, kept while it stays, for the odometer.
  const [odometer, setOdometer] = useState(() => ({ text: amount, ...digitKeys("", [], amount, 0) }));
  if (odometer.text !== amount) setOdometer({ text: amount, ...digitKeys(odometer.text, odometer.keys, amount, odometer.next) });
  const reduceMotion = useReducedMotion();
  // The Expense/Income fill blends from the other kind's colour once the
  // kind has been switched (not when the sheet opens).
  const [kindSwitched, setKindSwitched] = useState(false);
  const [currency, setCurrency] = useState(from?.currency ?? "PHP");
  const [description, setDescription] = useState(from?.description ?? feed?.prefill ?? "");
  const [categoryId, setCategoryId] = useState<string | undefined>(from?.categoryId);
  const [date, setDate] = useState(entry?.date ?? rule?.startDate ?? today());
  // The time is the owner's wall clock in their saved zone, which corefinance
  // reads it in; a new entry starts at now, an edit at the time it has.
  const zone = useUserTimezone().data?.timezone;
  const [time, setTime] = useState(() =>
    entry ? (clockOf(entry.occurredAt, zone) ?? "") : rule ? "" : (clockOf(new Date().toISOString(), zone) ?? ""),
  );
  const [priority, setPriority] = useState<Priority>(from?.priority ?? "want");
  const [notes, setNotes] = useState(from?.notes ?? "");
  const [showNotes, setShowNotes] = useState(!!from?.notes);
  const [repeat, setRepeat] = useState(!!rule || (target.mode === "new" && !!target.repeat));
  const [cadence, setCadence] = useState<Cadence>(rule?.cadence ?? "monthly");
  const [endDate, setEndDate] = useState<string | undefined>(rule?.endDate);
  const [tags, setTags] = useState<TagPick[] | null>(null);
  const [shares, setShares] = useState<ShareRow[]>(() =>
    (entry?.shares ?? []).map((s: Share) => ({ id: s.id, name: s.name, amount: s.amount, paid: s.paid })),
  );
  const [reimburse, setReimburse] = useState((entry?.shares?.length ?? 0) > 0);
  const [error, setError] = useState("");

  const categoriesQuery = useKindCategories(kind);
  const categories = categoriesQuery.data ?? [];
  const { data: entries = [] } = useEntries(kind);
  const { data: allTags = [] } = useTags();
  const tagIds = useEntryTags(kind);
  const hadTags = useMemo(() => (entry ? tagIds.get(entry.id) ?? [] : []), [entry, tagIds]);
  // The entry's tags arrive with the links; until the user changes them,
  // the sheet shows what the entry has.
  const shownTags: TagPick[] = tags ?? tagsOf(hadTags, allTags);

  const recents = useMemo(() => recentsOf(entries), [entries]);
  const usual = useMemo(() => usualPriority(entries), [entries]);
  const saveEntry = useSaveEntry(kind);
  const outbox = useOutbox();
  const saveRule = useSaveRule(kind);
  const { showToast } = useToast();
  const busy = saveEntry.isPending || saveRule.isPending;
  const [done, setDone] = useState(false);
  const [own, setOwn] = useState<OwnDraft | null>(
    entry?.conversion?.own ? { by: "pesos", text: String(entry.conversion.amountPHP) } : null,
  );

  const isNew = target.mode === "new";
  const value = Number(amount.replace(/,/g, ""));
  // What it comes to in pesos: at the rate the entry already has while its
  // currency and date stay (ADR-0003), else at the date's rate, or the live one.
  const { data: series } = useExchangeRates();
  const fixed =
    entry?.conversion && !entry.conversion.own && entry.currency === currency && entry.date === date ? entry.conversion.exchangeRate : undefined;
  const rate = fixed ?? pesoRate(currency, series, repeat ? undefined : date);
  const pesos = rate === undefined ? undefined : value * rate;
  // The owner's own pesos or rate, when they set one (corefinance ADR-0007).
  const canOwn = currency !== "PHP" && !repeat;
  const ownSent = canOwn ? ownConversionOf(own) : undefined;
  const ownNow = ownAmounts(value, ownSent);
  const changeAmount = (text: string) => {
    setOwn((o) => keepRate(o, value));
    setAmount(text);
  };
  const expense = kind === "expense";
  const sharesTotal = shares.reduce((sum, s) => sum + (Number(s.amount) || 0), 0);
  const anyPaidShare = shares.some((s) => s.paid);
  const sharesFit = !expense || !reimburse || sharesTotal <= value;
  const sharesValid =
    !reimburse || (shares.length > 0 && shares.every((s) => s.name.trim() !== "" && Number(s.amount) > 0));
  const valid = value > 0 && description.trim() !== "" && (!endDate || endDate >= date) && sharesFit && sharesValid;

  const pickCategory = (id: string | undefined) => {
    setCategoryId(id);
    if (id && usual.has(id)) setPriority(usual.get(id)!);
  };

  const switchKind = (k: LedgerKind) => {
    if (k === kind) return;
    setKind(k);
    setCategoryId(undefined);
    setTags([]);
    setShares([]);
    setReimburse(false);
  };

  const submit = async () => {
    if (!valid || busy) return;
    setError("");
    try {
      if (repeat) {
        const input = {
          description: description.trim(),
          amount: value,
          currency,
          category_id: categoryId,
          notes: notes.trim() || undefined,
          priority,
          recurring_type: cadence,
          start_date: date,
          end_date: endDate,
        };
        const saved = await saveRule.mutateAsync(rule ? { id: rule.id, rule: ruleInput(rule, input) } : { rule: input });
        const report = staleReport(saved?.stale_entries);
        if (rule && (report.review.length || report.skipped)) onStale?.(rule, report);
        showToast(rule ? "Rule saved" : `Rule added: ${money(value, currency)} ${cadencePhrase(cadence, date)}`, "success");
      } else {
        const noteId = feed && !entry ? newId() : undefined;
        const record = await saveEntry.mutateAsync({
          fromFeed: !!feed,
          noteId,
          id: entry?.id,
          original: entry,
          input: {
            description: description.trim(),
            amount: value,
            currency,
            own: ownSent ?? (entry?.conversion?.own ? null : undefined),
            date,
            time,
            categoryId,
            priority,
            notes: notes.trim(),
            marker: entry?.marker,
            // An edited entry keeps its status unless its new date says
            // otherwise.
            status: entry && entry.status === "skipped" ? "skipped" : undefined,
            ruleId: entry?.ruleId,
            shares: expense
              ? reimburse
                ? shares.map((s) => ({ id: s.id, name: s.name.trim(), amount: Number(s.amount) || 0 }))
                : []
              : undefined,
          },
          tags: tags ?? undefined,
          hadTags,
        });
        // A capture's note was queued after its record when the queue took it.
        await feed?.onSaved(record, kind, !entry, outbox.enabled ? noteId : undefined);
        showToast(entry ? "Saved" : `${expense ? "Expense" : "Income"} added${kind !== pageKind ? ` to ${expense ? "Expenses" : "Incomes"}` : ""}`, "success");
      }
      // The button turns into a check for a moment, then the sheet goes.
      setDone(true);
      window.setTimeout(sheet.close, 420);
    } catch (e) {
      if (isUnknownCategoryError(e)) {
        await categoriesQuery.refetch();
        setCategoryId(undefined);
        setError(PICK_ANOTHER_CATEGORY);
        return;
      }
      if (isUnsupportedCurrencyError(e)) {
        setError(UNSUPPORTED_CURRENCY);
        return;
      }
      if (isRateUnavailableError(e)) {
        setError(RATE_UNAVAILABLE);
        return;
      }
      setError(e instanceof GuestBlockedError ? e.message : `Couldn't save: ${(e as Error).message}`);
    }
  };

  const accent = expense ? "bg-primary text-primary-foreground" : "bg-emerald-400 text-emerald-950";
  const saveLabel = rule
    ? "Save rule"
    : entry
      ? "Save changes"
      : repeat
        ? `Add ${kind} rule${value > 0 ? ` · ${signed(kind, value, currency)} ${cadence}` : ""}`
        : `Add ${kind}${value > 0 ? ` · ${signed(kind, value, currency)}` : ""}`;

  const title = rule ? `Edit rule: ${rule.description}` : entry ? `Edit ${kind}` : `New ${kind}`;

  return (
    <BottomSheet
      wide
      open={sheet.open}
      onOpenChange={(o) => !o && onClose()}
      title={title}
      header={
        <div className="flex items-center justify-between">
          {/* On a wider screen the sheet's own Close (×) stands in; this keeps
              its room so the title stays centred. */}
          <button type="button" onClick={sheet.close} className="h-9 w-16 text-left text-[15px] font-medium text-muted-foreground hover:text-foreground sm:invisible">
            Cancel
          </button>
          {isNew ? (
            <div role="radiogroup" aria-label="Kind" className="flex rounded-full bg-muted p-[3px]">
              {(["expense", "income"] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  role="radio"
                  aria-checked={kind === k}
                  onClick={() => {
                    setKindSwitched(true);
                    switchKind(k);
                  }}
                  className={cn(
                    "relative isolate min-h-8 rounded-full px-4 text-[13px] font-semibold transition-colors duration-300",
                    kind === k ? (k === "expense" ? "text-primary-foreground" : "text-emerald-950") : "text-muted-foreground",
                  )}
                >
                  {/* One fill glides between the two and blends its colour. */}
                  {kind === k && (
                    <SelectionPill
                      group={kindGroup}
                      className="rounded-full"
                      style={{ backgroundColor: KIND_FILL[k] }}
                      initial={kindSwitched && !reduceMotion ? { backgroundColor: KIND_FILL[k === "expense" ? "income" : "expense"] } : false}
                      animate={{ backgroundColor: KIND_FILL[k] }}
                    />
                  )}
                  {k === "expense" ? "Expense" : "Income"}
                </button>
              ))}
            </div>
          ) : (
            <p className="text-[15px] font-semibold">{rule ? "Edit rule" : `Edit ${kind}`}</p>
          )}
          <span className="w-16" />
        </div>
      }
      footer={
        <div className="flex flex-col gap-2">
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <button
            type="button"
            onClick={submit}
            disabled={!valid || busy || done}
            className={cn(
              "flex min-h-[52px] w-full items-center justify-center rounded-2xl text-base font-semibold transition-[opacity,transform] duration-300 active:scale-[0.98] disabled:opacity-40",
              // Done reads at full strength, not as a disabled button.
              done && "disabled:opacity-100",
              accent,
            )}
          >
            <AnimatePresence mode="wait" initial={false}>
              {done ? (
                <motion.span
                  key="done"
                  initial={reduceMotion ? false : { scale: 0.4, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ type: "spring", bounce: 0.5, duration: 0.4 }}
                  className="flex items-center gap-2"
                >
                  <Check className="h-5 w-5" strokeWidth={3} aria-hidden />
                  <span className="sr-only">Saved</span>
                </motion.span>
              ) : (
                <motion.span key="label" exit={{ opacity: 0, scale: 0.9 }} transition={{ duration: 0.12 }}>
                  {busy ? "Saving…" : saveLabel}
                </motion.span>
              )}
            </AnimatePresence>
          </button>
        </div>
      }
    >
      <form
        className="flex flex-col gap-5 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] lg:gap-x-8 lg:gap-y-0"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        {/* Phone: one column (category third). Desktop: what and when on the
            left; category, tags, repeat and note on the right. */}
        <div className="contents lg:flex lg:flex-col lg:gap-5">
        {/* Amount */}
        <div className="flex flex-col items-center gap-1.5 pt-1">
          <label htmlFor="entry-amount" className="sr-only">
            Amount
          </label>
          <div className="flex items-baseline justify-center gap-1">
            <span className="font-mono text-2xl text-muted-foreground">
              {/* The sign turns over with the kind and takes its colour. */}
              <AnimatePresence initial={false} mode="popLayout">
                <motion.span
                  key={expense ? "expense" : "income"}
                  initial={{ opacity: 0, y: -10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 10 }}
                  transition={{ duration: 0.2, ease: "easeOut" }}
                  className={cn("inline-block", expense ? "text-primary" : "text-emerald-400")}
                >
                  {expense ? "−" : "+"}
                </motion.span>
              </AnimatePresence>
              {money(0, currency).replace("0", "")}
            </span>
            {/* The typed digits are drawn over the field, each rolling up
                into place like an odometer; the field's own text is
                transparent so only its caret and placeholder show. */}
            <span className="relative">
              <input
                id="entry-amount"
                inputMode="decimal"
                autoComplete="off"
                autoFocus={isNew}
                placeholder="0"
                value={amount}
                onChange={(e) => changeAmount(e.target.value.replace(/[^\d.,]/g, ""))}
                className="min-w-0 bg-transparent text-left font-mono text-[44px] leading-[1.15] font-medium tracking-tight text-transparent caret-primary outline-none placeholder:text-foreground/25"
                style={{ width: `${Math.max(1, amount.length) + 0.4}ch` }}
              />
              <span aria-hidden className="pointer-events-none absolute inset-0 flex items-center overflow-hidden font-mono text-[44px] leading-[1.15] font-medium tracking-tight text-foreground">
                <AnimatePresence initial={false} mode="popLayout">
                  {[...amount].map((ch, i) => (
                    <motion.span
                      key={odometer.keys[i]}
                      initial={reduceMotion ? false : { y: "70%", opacity: 0 }}
                      animate={{ y: 0, opacity: 1 }}
                      exit={reduceMotion ? undefined : { y: "-70%", opacity: 0 }}
                      transition={{ duration: 0.22, ease: "easeOut" }}
                      className="inline-block whitespace-pre"
                    >
                      {ch}
                    </motion.span>
                  ))}
                </AnimatePresence>
              </span>
            </span>
          </div>
          <label className="sr-only" htmlFor="entry-currency">
            Currency
          </label>
          <select
            id="entry-currency"
            value={currency}
            onChange={(e) => {
              setCurrency(e.target.value);
              setOwn(null);
            }}
            className="h-7 rounded-full border border-foreground/12 bg-transparent px-2.5 text-xs font-medium text-muted-foreground"
          >
            {CURRENCIES.map((c) => (
              <option key={c} value={c} className="bg-popover">
                {c}
              </option>
            ))}
          </select>
          {value > 0 && !ownNow && <InPesos currency={currency} php={pesos} approx={!fixed} className="text-center text-xs" />}
          {value > 0 && canOwn && <ActualPesos currency={currency} draft={own} now={ownNow} pesos={pesos} rate={rate} onChange={setOwn} />}
          {entry?.ruleId && (
            <p className="max-w-xs text-center text-xs leading-relaxed text-muted-foreground">
              Made by a rule. Changes here apply to this entry only; the rule keeps its own amount and schedule. To drop just this date,
              skip it rather than deleting or re-dating it.
            </p>
          )}
        </div>

        {/* Description */}
        <Field label={expense ? "What was it?" : "Where from?"} htmlFor="entry-description">
          <input
            id="entry-description"
            autoComplete="off"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={expense ? "e.g. lunch, bus, spotify" : "e.g. salary, baon"}
            className="min-h-12 rounded-2xl border border-foreground/12 bg-background px-3.5 text-base text-foreground outline-none placeholder:text-foreground/30 focus:border-primary/60"
          />
          {isNew && recents.length > 0 && !description && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-muted-foreground/70">Recent</span>
              {recents.map((r) => (
                <button
                  key={r.description}
                  type="button"
                  onClick={() => {
                    setDescription(r.description);
                    changeAmount(String(r.amount));
                    setCategoryId(r.categoryId);
                    setPriority(r.priority);
                  }}
                  className="h-7 rounded-full bg-muted px-2.5 text-[13px] font-medium text-foreground/85 hover:bg-muted/70"
                >
                  {r.description}
                </button>
              ))}
            </div>
          )}
        </Field>

        <div className="flex flex-col gap-5 max-lg:order-2">
        {/* Date */}
        <Field label={repeat ? "Starts" : "Date"}>
          <div className="flex flex-wrap gap-2">
            <Pill on={date === today()} onClick={() => setDate(today())}>
              Today
            </Pill>
            <Pill on={date === yesterday()} onClick={() => setDate(yesterday())}>
              Yesterday
            </Pill>
            <DatePill value={date} onChange={setDate} on={date !== today() && date !== yesterday()} />
          </div>
        </Field>

        {/* Time: a single entry's, not a rule's (rules are date-only). */}
        {!repeat && (
          <Field label="Time">
            <div className="flex flex-wrap gap-2">
              <TimePill value={time} onChange={setTime} />
              <Pill on={!time} onClick={() => setTime("")}>
                No time
              </Pill>
            </div>
          </Field>
        )}

        {/* Priority */}
        <Field label="Priority">
          <Segmented label="Priority" options={PRIORITIES} value={priority} onChange={setPriority} />
        </Field>

        </div>
        </div>
        <div className="contents lg:flex lg:flex-col lg:gap-5">
        <div className="max-lg:order-1">
        {/* Category */}
        <Field label="Category">
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 pt-0.5 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
            {categories
              .filter((c) => c.is_active !== false || c.id === categoryId)
              .map((c) => {
                const Icon = categoryIcon(c);
                const on = c.id === categoryId;
                const hue = hueClasses(c);
                return (
                  <button
                    key={c.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => pickCategory(on ? undefined : c.id)}
                    className={cn("inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3 text-sm font-medium transition-transform duration-150 active:scale-95", hue.chip, on && cn("ring-2", hue.ring))}
                  >
                    <Icon className="h-[15px] w-[15px]" aria-hidden />
                    {c.name}
                  </button>
                );
              })}
            {categories.length === 0 && (
              <span className="flex items-center gap-2 text-sm text-muted-foreground">
                <Tags className="h-4 w-4" aria-hidden />
                No categories available.
              </span>
            )}
          </div>
        </Field>

        </div>
        <div className="flex flex-col gap-5 max-lg:order-3">
        {/* Tags: they go on single entries, not rules. */}
        {!repeat && <TagField tags={shownTags} allTags={allTags} onChange={setTags} />}

        {/* Shares: what someone else owes for this expense (corefinance#35). */}
        {expense && !repeat && (
          <Field label="To reimburse">
            {!reimburse ? (
              <button
                type="button"
                onClick={() => {
                  setReimburse(true);
                  if (shares.length === 0) setShares([{ id: newId(), name: "", amount: 0 }]);
                }}
                className="flex min-h-[52px] w-full items-center justify-between rounded-2xl border border-foreground/10 bg-background px-3.5 text-left text-[15px] font-medium"
              >
                <span className="flex items-center gap-2.5">
                  <Users className="h-4 w-4 text-muted-foreground" aria-hidden />
                  Someone owes me
                </span>
                <span className="flex items-center gap-2.5 text-sm text-muted-foreground">
                  Fronted for others
                  <Switch on={false} label="To reimburse" />
                </span>
              </button>
            ) : (
              <div className="flex flex-col gap-3 rounded-2xl border border-primary/30 bg-primary/[0.07] p-3.5">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2 text-[15px] font-medium text-[#f4a084]">
                    <Users className="h-4 w-4" aria-hidden />
                    Shares
                  </span>
                  <Switch
                    on
                    label="To reimburse"
                    onChange={() => {
                      if (anyPaidShare) return;
                      setReimburse(false);
                      setShares([]);
                    }}
                  />
                </div>
                <p className="text-[13px] leading-relaxed text-foreground/85">
                  Who owes you for this? Mark a share paid on the entry once they pay; it becomes a reimbursement income.
                </p>
                {shares.map((s, i) => (
                  <div key={s.id ?? i} className="flex items-center gap-2">
                    <input
                      aria-label={`Who owes, share ${i + 1}`}
                      value={s.name}
                      disabled={s.paid}
                      onChange={(e) => setShares(shares.map((row, j) => (j === i ? { ...row, name: e.target.value } : row)))}
                      placeholder="Name"
                      className="min-h-10 min-w-0 flex-1 rounded-xl border border-foreground/12 bg-background px-3 text-[15px] outline-none placeholder:text-foreground/30 focus:border-primary/60 disabled:opacity-60"
                    />
                    <input
                      aria-label={`Amount owed, share ${i + 1}`}
                      type="number"
                      min="0"
                      step="0.01"
                      value={s.amount || ""}
                      disabled={s.paid}
                      onChange={(e) => setShares(shares.map((row, j) => (j === i ? { ...row, amount: parseFloat(e.target.value) || 0 } : row)))}
                      placeholder="0.00"
                      className="min-h-10 w-28 rounded-xl border border-foreground/12 bg-background px-3 text-right font-mono text-[15px] outline-none focus:border-primary/60 disabled:opacity-60"
                    />
                    {s.paid ? (
                      <span className="shrink-0 rounded-full bg-emerald-400/15 px-2 py-1 text-[11px] font-semibold text-emerald-300">paid</span>
                    ) : (
                      <button
                        type="button"
                        aria-label={`Remove share ${i + 1}`}
                        onClick={() => setShares(shares.filter((_, j) => j !== i))}
                        className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-foreground/5 hover:text-foreground"
                      >
                        <X className="h-4 w-4" aria-hidden />
                      </button>
                    )}
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() => setShares([...shares, { id: newId(), name: "", amount: 0 }])}
                  className="flex min-h-9 items-center gap-1.5 self-start rounded-full border border-dashed border-foreground/25 px-3 text-[13px] font-medium text-muted-foreground hover:text-foreground"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden />
                  Add someone
                </button>
                <div className="flex items-baseline justify-between border-t border-foreground/10 pt-2.5 text-sm">
                  <span className="text-muted-foreground">Your cost</span>
                  <span className="font-mono font-semibold">{money(value - sharesTotal, currency)}</span>
                </div>
                {!sharesFit && (
                  <p role="alert" className="text-xs text-destructive">
                    Shares add up to more than the expense.
                  </p>
                )}
                {anyPaidShare && (
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    A paid share can't be changed here. Unmark it on the entry first.
                  </p>
                )}
              </div>
            )}
          </Field>
        )}

        {/* Repeat */}
        {((isNew && !feed) || rule) &&
          (repeat ? (
            <div className="flex flex-col gap-3 rounded-2xl border border-primary/30 bg-primary/[0.07] p-3.5">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-[15px] font-medium text-[#f4a084]">
                  <Repeat className="h-4 w-4" aria-hidden />
                  Repeats
                </span>
                {!rule && <Switch on label="Repeat" onChange={() => setRepeat(false)} />}
              </div>
              <Segmented label="How often" options={CADENCES} value={cadence} onChange={setCadence} activeClass="bg-primary text-primary-foreground" />
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[13px] text-muted-foreground">Ends</span>
                <Pill on={!endDate} onClick={() => setEndDate(undefined)}>
                  Never
                </Pill>
                <DatePill value={endDate} onChange={setEndDate} on={!!endDate} placeholder="On a date" min={date} />
              </div>
              <p className="text-[13px] leading-relaxed text-foreground/85">
                {rule ? (
                  <>Changes apply from the next entry on; the entries it already made stay as they are.</>
                ) : (
                  <>
                    Makes a rule:{" "}
                    <b className="font-semibold text-foreground">
                      {value > 0 ? money(value, currency) : "this amount"} {cadencePhrase(cadence, date)}
                    </b>
                    , starting {longDate(date)}
                    {endDate ? ` until ${longDate(endDate)}` : ""}. Each one shows up under Rules and in the Feed on its day.
                  </>
                )}
              </p>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setRepeat(true)}
              className="flex min-h-[52px] items-center justify-between rounded-2xl border border-foreground/10 bg-background px-3.5 text-left text-[15px] font-medium"
            >
              <span className="flex items-center gap-2.5">
                <Repeat className="h-4 w-4 text-muted-foreground" aria-hidden />
                Repeat
              </span>
              <span className="flex items-center gap-2.5 text-sm text-muted-foreground">
                Doesn't repeat
                <Switch on={false} label="Repeat" />
              </span>
            </button>
          ))}

        {/* Note */}
        {showNotes ? (
          <Field label="Note" htmlFor="entry-notes">
            <textarea
              id="entry-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="rounded-2xl border border-foreground/12 bg-background px-3.5 py-2.5 text-[15px] outline-none focus:border-primary/60"
            />
          </Field>
        ) : (
          <button type="button" onClick={() => setShowNotes(true)} className="self-start text-sm font-medium text-muted-foreground hover:text-foreground">
            + Add a note
          </button>
        )}
        </div>
        </div>
        <button type="submit" hidden />
      </form>
    </BottomSheet>
  );
}

function Switch({ on, label, onChange }: { on: boolean; label: string; onChange?: () => void }) {
  const knob = (
    <span className={cn("relative inline-block h-6 w-[42px] shrink-0 rounded-full align-middle transition-colors", on ? "bg-primary" : "bg-stone-700")}>
      <span className={cn("absolute top-[3px] h-[18px] w-[18px] rounded-full transition-all", on ? "right-[3px] bg-background" : "left-[3px] bg-muted-foreground")} />
    </span>
  );
  // Inside a button the whole row toggles; alone it is its own switch.
  return onChange ? (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={onChange}>
      {knob}
    </button>
  ) : (
    <span role="presentation">{knob}</span>
  );
}

// TimePill is a pill that opens the device's time picker; it reads "Set a
// time" while there is none.
function TimePill({ value, onChange }: { value: string; onChange: (t: string) => void }) {
  return (
    <span
      className={cn(
        "relative inline-flex h-[34px] shrink-0 items-center gap-1.5 rounded-full px-3.5 text-sm",
        value ? "bg-foreground font-semibold text-background" : "border border-foreground/15 font-medium",
      )}
    >
      <Clock className="h-3.5 w-3.5" aria-hidden />
      <span className="tabular-nums">{value ? clockLabel(value) : "Set a time"}</span>
      <input
        type="time"
        aria-label="Time of day"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onClick={(e) => {
          // A desktop browser opens the picker only from its own clock icon,
          // which the hidden input leaves out of reach, so open it here.
          try {
            e.currentTarget.showPicker?.();
          } catch {
            /* the browser opens it itself */
          }
        }}
        className="absolute inset-0 cursor-pointer opacity-0"
      />
    </span>
  );
}

// DatePill is a pill that opens the device's date picker.
function DatePill({
  value,
  onChange,
  on,
  placeholder = "Pick a date",
  min,
}: {
  value?: string;
  onChange: (d: string) => void;
  on: boolean;
  placeholder?: string;
  min?: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <span
      className={cn(
        "relative inline-flex h-[34px] shrink-0 items-center gap-1.5 rounded-full px-3.5 text-sm",
        on ? "bg-foreground font-semibold text-background" : "border border-foreground/15 font-medium",
      )}
    >
      <CalendarDays className="h-3.5 w-3.5" aria-hidden />
      {on && value ? longDate(value) : placeholder}
      <input
        ref={ref}
        type="date"
        aria-label={placeholder}
        value={value ?? ""}
        min={min}
        onChange={(e) => e.target.value && onChange(e.target.value)}
        onClick={() => {
          try {
            ref.current?.showPicker?.();
          } catch {
            /* the browser opens it itself */
          }
        }}
        className="absolute inset-0 cursor-pointer opacity-0"
      />
    </span>
  );
}

// TagField shows the owner's tags as chips to tap, like the categories: a
// tap picks one, another drops it. "New tag" opens a field that filters the
// chips as it is typed and makes a tag that doesn't exist yet.
function TagField({ tags, allTags, onChange }: { tags: TagPick[]; allTags: { id: string; name: string }[]; onChange: (t: TagPick[]) => void }) {
  const [adding, setAdding] = useState(false);
  const [text, setText] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (adding) inputRef.current?.focus();
  }, [adding]);

  const name = text.trim().replace(/^#/, "");
  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
  const picked = (n: string) => tags.some((t) => same(t.name, n));
  // Every saved tag, then any picked one made in this sheet and not saved yet.
  const chips: TagPick[] = [...allTags, ...tags.filter((t) => !allTags.some((a) => same(a.name, t.name)))];
  const shown = name ? chips.filter((t) => t.name.toLowerCase().includes(name.toLowerCase())) : chips;
  const toggle = (t: TagPick) => onChange(picked(t.name) ? tags.filter((x) => !same(x.name, t.name)) : [...tags, t]);
  const create = () => {
    if (!name) return;
    const existing = chips.find((t) => same(t.name, name));
    if (!existing || !picked(existing.name)) onChange([...tags, existing ?? { name }]);
    setText("");
    setAdding(false);
  };

  return (
    <Field label="Tags">
      <div className="flex flex-wrap items-center gap-1.5">
        {shown.map((t) => {
          const on = picked(t.name);
          return (
            <button
              key={t.name}
              type="button"
              aria-pressed={on}
              onMouseDown={(e) => adding && e.preventDefault()}
              onClick={() => toggle(t)}
              className={cn(
                "inline-flex h-[30px] items-center gap-1 rounded-full border px-2.5 text-[13px] font-medium transition-[color,background-color,border-color,transform] duration-150 active:scale-95",
                on ? "border-pink-300/60 bg-pink-300/15 text-pink-200" : "border-foreground/15 text-foreground/70 hover:text-foreground",
              )}
            >
              {on && <Check className="h-3 w-3" aria-hidden />}#{t.name}
            </button>
          );
        })}
        {adding ? (
          <input
            ref={inputRef}
            value={text}
            placeholder="tag name"
            aria-label="New tag"
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                create();
              } else if (e.key === "Escape") {
                setText("");
                setAdding(false);
              }
            }}
            onBlur={() => !text && setAdding(false)}
            className="h-[30px] w-32 rounded-full border border-foreground/20 bg-background px-3 text-[13px] outline-none focus:border-pink-300/60"
          />
        ) : (
          <button
            type="button"
            aria-label="New tag"
            onClick={() => setAdding(true)}
            className="inline-flex h-[30px] items-center gap-1 rounded-full border border-dashed border-foreground/25 px-2.5 text-[13px] font-medium text-muted-foreground transition-transform duration-150 active:scale-95"
          >
            <Plus className="h-3 w-3" /> New
          </button>
        )}
        {adding && name && !chips.some((t) => same(t.name, name)) && (
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={create}
            className="h-[30px] rounded-full border border-dashed border-pink-300/40 px-2.5 text-[13px] text-pink-200"
          >
            Create #{name}
          </button>
        )}
      </div>
    </Field>
  );
}

// ActualPesos is where the owner says what an amount in another currency
// really came to: the pesos, or the rate. Until they do, both show CORE's; an
// emptied field is CORE's again.
function ActualPesos({
  currency,
  draft,
  now,
  pesos,
  rate,
  onChange,
}: {
  currency: string;
  draft: OwnDraft | null;
  now: { pesos: number; rate: number } | undefined;
  pesos: number | undefined;
  rate: number | undefined;
  onChange: (draft: OwnDraft | null) => void;
}) {
  const text = (by: OwnDraft["by"]) => {
    if (draft?.by === by) return draft.text;
    if (now) return by === "pesos" ? now.pesos.toFixed(2) : String(Number(now.rate.toFixed(4)));
    return "";
  };
  const field = (by: OwnDraft["by"], label: string, core: string) => (
    <label className="flex min-w-0 flex-1 flex-col gap-1 text-xs text-muted-foreground">
      {label}
      <input
        inputMode="decimal"
        autoComplete="off"
        value={text(by)}
        placeholder={core}
        onChange={(e) => onChange({ by, text: e.target.value.replace(/[^\d.,]/g, "") })}
        className="min-h-11 w-full rounded-xl border border-foreground/12 bg-background px-3 font-mono text-base text-foreground tabular-nums outline-none placeholder:text-foreground/40 focus:border-primary/60"
      />
    </label>
  );
  return (
    <div role="group" aria-label="Actual pesos" className="mt-1 flex w-full max-w-xs flex-col gap-1.5">
      <div className="flex gap-2">
        {field("pesos", "Actual pesos", pesos === undefined ? "" : pesos.toFixed(2))}
        {field("rate", `Pesos per ${currency}`, rate === undefined ? "" : String(Number(rate.toFixed(4))))}
      </div>
      {now ? (
        <p className="flex items-center justify-between text-xs text-muted-foreground">
          Your rate
          <button type="button" onClick={() => onChange(null)} className="min-h-8 font-medium text-foreground/85 underline underline-offset-2">
            Use CORE's rate
          </button>
        </p>
      ) : (
        <p className="text-xs text-muted-foreground">Paid or got a different amount? Change either one.</p>
      )}
    </div>
  );
}
