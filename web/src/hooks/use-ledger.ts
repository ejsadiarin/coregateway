import { ownRecordFields, type OwnConversion } from "@/lib/own-rate";
import { useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError, isRateUnavailableError, createExpense, createIncome, createTag, deleteExpense, deleteIncome, fetchExpenseCategories, fetchIncome, fetchExpenses, fetchIncomeCategories, fetchIncomes, isUnknownCategoryError, setExpenseSharePaid } from "@/lib/api";
import { deleteBudgetNote, readAll, syncBudgetNotes, syncRecordOf } from "@/lib/budget-sync";
import { feedKey, isFeedData, removeRecordNotes, type FeedData } from "@/lib/feed";
import { forgetBudgetRecord, rememberBudgetRecord } from "@/lib/feed-records";
import { clockOf, entryOf, ruleOf, skipStatus, today, withHues, type Cadence, type Entry, type LedgerKind, type Priority, type Rule, type ShareInput } from "@/lib/ledger";
import { ruleReviewKey } from "@/hooks/use-rule-review";
import { editToPickCategory } from "@/lib/category-error";
import { addTag, createRule, fetchRules, fetchTagLinks, removeTag, updateRule, type RuleInput } from "@/lib/ledger-api";
import {
  budgetKeys,
  categoryListKey,
  GuestBlockedError,
  invalidateMoneyReads,
  saveFailureMessage,
  useCreateExpense,
  useCreateIncome,
  useUpdateExpense,
  useUpdateIncome,
} from "@/hooks/use-budget";
import { useAuth } from "@/contexts/auth-context";
import { useOutbox } from "@/contexts/outbox-context";
import { nextSeq } from "@/lib/outbox-notes";
import { pesoEstimate, recordItems, recordsPath, waitingEntries, withWaiting, zonedMoment, type RecordRequest } from "@/lib/outbox-records";
import {
  changedFields,
  queueNewTags,
  recordDeletedItem,
  recordEditItem,
  recordNoteDeletedItem,
  recordTagItem,
  tagItem,
} from "@/lib/outbox-edits";
import { SETTLE_MS, type OutboxItem } from "@/lib/outbox";
import { cancelledTick, sharePaidItem, withQueuedEntryShares } from "@/lib/outbox-shares";
import { todayIn } from "@/lib/kanban-schedule";
import { loadRates } from "@/lib/exchange";
import { useUserTimezone } from "@/hooks/use-user-timezone";
import { useToast } from "@/components/ui/toast";
import type { Category, Expense, Income, Tag } from "@/types/api";
import { newId } from "@/lib/new-id";
import { holdDelete, releaseDelete, useHeldDeletes } from "@/lib/held-deletes";

// The data behind the Expenses and Incomes pages: every entry of one kind,
// its rules (paused ones too), its categories and the tags on each entry.

const recordsKey = (kind: LedgerKind) => [...(kind === "expense" ? budgetKeys.expenses() : budgetKeys.incomes()), "all"] as const;
const rulesKey = (kind: LedgerKind) =>
  [...(kind === "expense" ? budgetKeys.recurringExpenses() : budgetKeys.recurringIncomes()), "withPaused"] as const;
const tagLinksKey = [...budgetKeys.tags(), "links"] as const;
const PAGE = 1000;

// useEntries lists corefinance's entries of a kind, with the ones still in
// the Outbox queue among them, marked (ADR-0009).
export function useEntries(kind: LedgerKind) {
  const q = useServedEntries(kind);
  const { items } = useOutbox();
  const waiting = useMemo(() => waitingEntries(items, kind), [items, kind]);
  // Deleted, but still able to be undone: already out of every list.
  const held = useHeldDeletes();
  // Shares ticked while their tick waits to send show ticked.
  const data = useMemo(() => {
    const all = q.data ? withWaiting(q.data, waiting) : waiting.length > 0 ? waiting : undefined;
    const kept = held.size > 0 ? all?.filter((e) => !held.has(e.id)) : all;
    return kept && withQueuedEntryShares(kept, items);
  }, [q.data, waiting, items, held]);
  // Waiting entries with nothing else to show (offline, nothing loaded
  // here yet) are the list, not a list still loading or failing.
  const shown = !q.data && waiting.length > 0;
  return { ...q, data, ...(shown && { isLoading: false, isPending: false, isError: false }) };
}

function useServedEntries(kind: LedgerKind) {
  return useQuery<Entry[]>({
    queryKey: recordsKey(kind),
    queryFn: async () => {
      const rows =
        kind === "expense"
          ? await readAll<Expense>((page) => fetchExpenses({ page, page_size: PAGE }))
          : await readAll<Income>((page) => fetchIncomes({ page, page_size: PAGE }));
      return rows.map((r) => entryOf(kind, r));
    },
    staleTime: 60000,
  });
}

export function useRules(kind: LedgerKind) {
  return useQuery<Rule[]>({
    queryKey: rulesKey(kind),
    queryFn: async () => (await fetchRules(kind)).map((r) => ruleOf(kind, r)),
    staleTime: 60000,
  });
}

export function useKindCategories(kind: LedgerKind) {
  return useQuery<Category[]>({
    queryKey: categoryListKey(kind),
    queryFn: async () => (await (kind === "expense" ? fetchExpenseCategories() : fetchIncomeCategories())) ?? [],
    // Each category gets a color of its own here, so every chip agrees.
    select: withHues,
    staleTime: 300000,
  });
}

// useEntryTags maps each entry of a kind to the ids of its tags, the
// tags of entries still in the Outbox queue too.
export function useEntryTags(kind: LedgerKind) {
  const q = useQuery({ queryKey: tagLinksKey, queryFn: fetchTagLinks, staleTime: 60000 });
  const { items } = useOutbox();
  const byRecord = useMemo(() => {
    const m = new Map<string, string[]>();
    const add = (record: string, tag: string) => {
      const had = m.get(record) ?? [];
      if (!had.includes(tag)) m.set(record, [...had, tag]);
    };
    for (const l of (kind === "expense" ? q.data?.expenses : q.data?.incomes) ?? []) add(l.record_id, l.tag_id);
    const prefix = `${recordsPath(kind)}/`;
    for (const i of items) {
      if (i.kind !== "record-tag" || !i.path.startsWith(prefix)) continue;
      add(i.path.slice(prefix.length).split("/")[0], (i.body as { tag_id: string }).tag_id);
    }
    return m;
  }, [q.data, kind, items]);
  return byRecord;
}

// EntryInput is what the new-entry sheet collects for a single entry.
export interface EntryInput {
  description: string;
  amount: number;
  currency: string;
  // own is the pesos or rate the owner set (corefinance ADR-0007): null goes
  // back to CORE's, absent says nothing.
  own?: OwnConversion | null;
  date: string;
  // time is when on date it happened, HH:mm in the owner's zone; empty or
  // absent for no time.
  time?: string;
  categoryId?: string;
  priority: Priority;
  notes: string;
  marker?: string;
  status?: Entry["status"];
  ruleId?: string;
  // shares is an expense's parts fronted for others (corefinance#35).
  shares?: ShareInput[];
}

// TagPick is a tag picked in the sheet: an existing one, or a new name.
export type TagPick = { id: string; name: string } | { id?: undefined; name: string };

// entryRequest is the create or update body for an entry. An update without
// a time clears the record's time, so an edit always sends the time it has.
export function entryRequest(kind: LedgerKind, e: EntryInput) {
  const shared = {
    description: e.description,
    amount: e.amount,
    currency: e.currency,
    ...(e.own !== undefined && { own_conversion: e.own ?? {} }),
    category_id: e.categoryId,
    notes: [e.marker, e.notes].filter(Boolean).join(" ") || undefined,
    priority: e.priority,
    recurring_type: "one-time" as const,
    status: e.status ?? (e.date > today() ? "pending" : "posted"),
    source_rule_id: e.ruleId,
  };
  const at = e.time ? { time: e.time } : {};
  const shares = e.shares !== undefined ? { shares: e.shares } : {};
  return kind === "expense"
    ? { ...shared, ...at, ...shares, expense_date: e.date, is_debt: false }
    : { ...shared, ...at, date: e.date };
}

// refusalOf is the error a sheet shows for an item's first answer: a
// refusal, or an exchange rate corefinance can't fetch now (502). Anything
// else (sent, still waiting, a retry) is no error.
function refusalOf(answer: "sent" | "waiting" | OutboxItem): ApiError | undefined {
  if (typeof answer !== "object") return undefined;
  const rate = answer.status === 502 && isRateUnavailableError(new ApiError(502, answer.reason ?? ""));
  return answer.state === "refused" || rate ? new ApiError(answer.status ?? 400, answer.reason ?? "") : undefined;
}

// useSaveEntry creates or updates an entry and sets its tags.
export function useSaveEntry(kind: LedgerKind) {
  const qc = useQueryClient();
  const { isGuest, user } = useAuth();
  const outbox = useOutbox();
  const zone = useUserTimezone().data?.timezone;
  const createE = useCreateExpense();
  const updateE = useUpdateExpense();
  const createI = useCreateIncome();
  const updateI = useUpdateIncome();

  return useMutation({
    mutationFn: async ({
      id,
      input,
      tags,
      hadTags = [],
      fromFeed = false,
      noteId,
      original,
    }: {
      id?: string;
      input: EntryInput;
      tags?: TagPick[];
      hadTags?: string[];
      // A new entry captured in the Feed gets the note the Feed posts for
      // it, not a synced one.
      fromFeed?: boolean;
      // The id of that note, picked by the Feed so it can show it landing.
      noteId?: string;
      // The entry as it was before an edit, for the fields it changed.
      original?: Entry;
    }) => {
      const b = entryRequest(kind, input);
      let record: Expense | Income;
      // An edit goes through the queue too: only the fields it changes,
      // with the device's edit time (coregateway#96). A record still in
      // the queue waits for its create; a refused one is replaced with the
      // edit under the same id, so its tags and note keep waiting behind
      // it (coregateway#105).
      if (id && original && outbox.enabled && user) {
        const failed = outbox.items.find((i) => i.kind === "record" && i.id === id && i.state === "refused");
        if (failed) {
          // Its tags, note and sync are rebuilt from the edit too, so the
          // retry sends what the sheet now says; the record keeps its place
          // in the queue (coregateway#105).
          const now = new Date();
          const newTags = queueNewTags(tags, { account: user.id, now, seq: nextSeq, newId, waitFor: id });
          const fresh = recordItems({
            account: user.id,
            kind,
            id,
            request: b as RecordRequest,
            now,
            seq: nextSeq,
            zone,
            tagIds: newTags.ids,
            noteId: (failed.shows as { note_id?: string } | undefined)?.note_id,
            rates: loadRates()?.series,
          });
          fresh[0] = { ...fresh[0], made_at: failed.made_at, seq: failed.seq };
          const parts = outbox.items.filter(
            (i) => i.key !== failed.key && (i.shows as { record_id?: string } | undefined)?.record_id === id,
          );
          for (const part of parts) await outbox.discard(part.key);
          await outbox.enqueueAll([...fresh, ...newTags.items]);
          const shown = (fresh[0].shows as { record: Expense | Income }).record;
          rememberBudgetRecord(qc, kind, shown);
          qc.invalidateQueries({ queryKey: feedKey });
          return shown;
        }
        const prev = entryRequest(kind, entryInput(original, {}, zone)) as Record<string, unknown>;
        const changes = changedFields(b as Record<string, unknown>, prev);
        const now = new Date();
        const at = now.toISOString();
        // While its currency and date stay, so does the rate it has (ADR-0003).
        const kept =
          original.conversion && !original.conversion.own && original.currency === input.currency && original.date === input.date
            ? original.conversion
            : undefined;
        const amount_php = kept
          ? Math.round(input.amount * kept.exchangeRate * 100) / 100
          : pesoEstimate(input.amount, input.currency, loadRates()?.series, input.date);
        const shown = {
          ...b,
          id,
          created_at: original.createdAt,
          updated_at: at,
          occurred_at: (input.time && zonedMoment(input.date, input.time, zone)) || null,
          ...(amount_php !== undefined && { amount_php }),
          ...(kept && { exchange_rate: kept.exchangeRate, rate_date: kept.rateDate }),
          ...ownRecordFields(input.amount, input.date, input.own),
        } as unknown as Expense | Income;
        const items: OutboxItem[] = [];
        const edit =
          Object.keys(changes).length > 0
            ? recordEditItem({ account: user.id, kind, changes, record: shown, now, seq: nextSeq() })
            : undefined;
        if (edit) items.push(edit);
        // Tags changed with the edit wait for the record too; a tag made
        // here gets the web's id and its link waits for it (coregateway#104),
        // and it waits for the edit, so an edit refused here takes it back.
        const newTags = queueNewTags(tags, { account: user.id, now, seq: nextSeq, newId, waitFor: edit?.id });
        const tagItems = newTags.items;
        const queuedTags = newTags.fresh;
        const want = newTags.ids;
        for (const t of want) {
          if (!hadTags.includes(t)) {
            items.push(
              recordTagItem({
                account: user.id,
                kind,
                recordId: id,
                tagId: t,
                add: true,
                now,
                seq: nextSeq(),
                waits: queuedTags.has(t) ? [t] : [],
              }),
            );
          }
        }
        for (const t of hadTags) {
          if (!want.includes(t)) items.push(recordTagItem({ account: user.id, kind, recordId: id, tagId: t, add: false, now, seq: nextSeq() }));
        }
        items.push(...tagItems);
        if (items.length > 0) await outbox.enqueueAll(items);
        // Online, the sheet waits a moment for corefinance's answer, as a
        // create does, so a refusal the owner can fix shows here and the
        // edit is taken back out of the queue (with what it queued).
        if (edit && navigator.onLine) {
          const refused = refusalOf(await outbox.settled(edit.key, SETTLE_MS));
          if (refused) {
            for (const i of items) await outbox.discard(i.key);
            throw refused;
          }
        }
        if (edit) {
          const entry = entryOf(kind, shown);
          qc.setQueryData<Entry[]>(recordsKey(kind), (d) => d?.map((e) => (e.id === id ? entry : e)));
          rememberBudgetRecord(qc, kind, shown);
        }
        qc.invalidateQueries({ queryKey: feedKey });
        qc.invalidateQueries({ queryKey: budgetKeys.tags() });
        return shown;
      }
      // A new entry goes through the Outbox queue, online or not, with its
      // tags and its note after it (ADR-0009); demo guests go straight to
      // corefinance.
      if (!id && outbox.enabled && user) {
        // A tag made here gets the web's id, and the record's tag link
        // waits for it (coregateway#104).
        const now = new Date();
        const recordId = newId();
        // New tags wait for the record: a save refused here takes them back.
        const newTags = queueNewTags(tags, { account: user.id, now, seq: nextSeq, newId, waitFor: recordId });
        const tagIds = newTags.ids;
        const tagItems = newTags.items;
        const items = [
          ...recordItems({
            account: user.id,
            kind,
            id: recordId,
            request: b as RecordRequest,
            now,
            seq: nextSeq,
            zone,
            tagIds,
            noteId: fromFeed ? (noteId ?? newId()) : undefined,
            rates: loadRates()?.series,
          }),
          ...tagItems,
        ];
        let kept = true;
        try {
          await outbox.enqueueAll(items);
        } catch (err) {
          // Storage blocked or full: online, a Budget page entry is saved
          // straight away as before; otherwise the sheet keeps it.
          kept = false;
          if (fromFeed || !navigator.onLine) {
            const full = err instanceof DOMException && err.name === "QuotaExceededError";
            throw new Error(
              full
                ? "This device is full: free up some space, then save again."
                : "Couldn't keep this on the device: storage is full or blocked.",
            );
          }
          // The direct save below creates the new tags by name.
        }
        if (kept) {
          // Online, the sheet waits a moment for corefinance's answer, so a
          // refusal the owner can fix (a category gone from the list, a
          // currency it can't price) shows here as before: the record is
          // taken back out of the queue and the sheet stays open.
          if (navigator.onLine) {
            // Refused, or a rate corefinance can't fetch now (502): the
            // sheet says so as before, and what this save queued goes.
            // Anything else waiting retries.
            const refused = refusalOf(await outbox.settled(items[0].key, SETTLE_MS));
            if (refused) {
              for (const i of items) await outbox.discard(i.key);
              throw refused;
            }
          }
          const at = items[0].made_at;
          return { ...b, id: recordId, created_at: at, updated_at: at } as unknown as Expense | Income;
        }
      }
      if (fromFeed && !id) {
        if (isGuest) throw new GuestBlockedError();
        record = kind === "expense" ? await createExpense(b as Parameters<typeof createExpense>[0]) : await createIncome(b as Parameters<typeof createIncome>[0]);
        qc.invalidateQueries({ queryKey: budgetKeys.all });
      } else if (kind === "expense") {
        // The cast drops the income-only shape; entryRequest() built an expense.
        record = id
          ? await updateE.mutateAsync({ id, data: b as Parameters<typeof updateE.mutateAsync>[0]["data"] })
          : await createE.mutateAsync(b as Parameters<typeof createE.mutateAsync>[0]);
      } else {
        record = id
          ? await updateI.mutateAsync({ id, data: b as Parameters<typeof updateI.mutateAsync>[0]["data"] })
          : await createI.mutateAsync(b as Parameters<typeof createI.mutateAsync>[0]);
      }
      if (id) {
        // A list read started before this edit (the sheet's own) would land
        // after it and count as fresh: drop it, and read again.
        await qc.cancelQueries({ queryKey: recordsKey(kind) });
        void qc.invalidateQueries({ queryKey: recordsKey(kind) });
      }
      if (tags) {
        const want: string[] = [];
        for (const t of tags) want.push(t.id ?? (await createTag({ name: t.name })).id);
        for (const t of want) if (!hadTags.includes(t)) await addTag(kind, record.id, t);
        for (const t of hadTags) if (!want.includes(t)) await removeTag(kind, record.id, t);
      }
      return record;
    },
    onError: (error) => {
      // A refused category is gone from the fixed list; read it again so the
      // next pick can only name a current one.
      if (isUnknownCategoryError(error)) qc.invalidateQueries({ queryKey: categoryListKey(kind) });
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: budgetKeys.tags() });
    },
  });
}

// useSaveTag creates a tag, through the queue when the device can keep
// one: the tag gets the web's id and any record link waits for it
// (coregateway#104).
export function useSaveTag() {
  const qc = useQueryClient();
  const { isGuest, user } = useAuth();
  const outbox = useOutbox();
  return useMutation({
    mutationFn: async ({ name, color }: { name: string; color?: string }) => {
      if (isGuest) throw new GuestBlockedError();
      if (!outbox.enabled || !user) return createTag({ name, color });
      const id = newId();
      const now = new Date();
      const tag: Tag = { id, name, ...(color && { color }) };
      // useTags shows it from the queue until corefinance lists it.
      await outbox.enqueue(tagItem({ account: user.id, id, name, color, now, seq: nextSeq() }));
      return tag;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: budgetKeys.tags() }),
  });
}

export function useDeleteEntry(kind: LedgerKind) {
  const qc = useQueryClient();
  const { isGuest, user } = useAuth();
  const outbox = useOutbox();
  return useMutation({
    mutationFn: async (id: string) => {
      if (isGuest) throw new GuestBlockedError();
      if (!outbox.enabled || !user) {
        await (kind === "expense" ? deleteExpense(id) : deleteIncome(id));
        return;
      }
      const entry = (qc.getQueryData<Entry[]>(recordsKey(kind)) ?? []).find((e) => e.id === id);
      // A record still in the queue was never made: drop its create.
      if (entry?.queued) {
        const item = outbox.items.find((i) => i.kind === "record" && i.id === id);
        if (item) {
          await outbox.discard(item.key);
          qc.setQueryData<Entry[]>(recordsKey(kind), (d) => d?.filter((e) => e.id !== id));
          qc.setQueriesData<FeedData>({ queryKey: feedKey, predicate: (q) => isFeedData(q.state.data) }, (d) =>
            removeRecordNotes(d, id),
          );
          return;
        }
      }
      const record = {
        id,
        description: entry?.description,
        amount: entry?.amount,
        currency: entry?.currency,
      } as Expense | Income;
      const now = new Date();
      const del = recordDeletedItem({ account: user.id, kind, record, now, seq: nextSeq() });
      const note = recordNoteDeletedItem({
        account: user.id,
        kind,
        record,
        now,
        seq: nextSeq(),
        after: [del.id],
      });
      await outbox.enqueueAll([del, note]);
      // The list drops it now; its note follows the Feed's read, which
      // keeps a Feed-made note as a deleted line and drops a budget-made one.
      qc.setQueryData<Entry[]>(recordsKey(kind), (d) => d?.filter((e) => e.id !== id));
      forgetBudgetRecord(qc, kind, id);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: budgetKeys.tags() });
      invalidateMoneyReads(qc);
    },
  });
}

// useDeleteWithUndo deletes an entry without asking first: it goes at once,
// and the toast's Undo brings it back as it was (lib/held-deletes).
export function useDeleteWithUndo(kind: LedgerKind) {
  const { isGuest } = useAuth();
  const { showToast } = useToast();
  const { mutateAsync } = useDeleteEntry(kind);
  return (entry: Pick<Entry, "id" | "description">) => {
    if (isGuest) {
      showToast(new GuestBlockedError().message, "error");
      return;
    }
    holdDelete(entry.id, () =>
      mutateAsync(entry.id).catch((e: Error) => showToast(`Couldn't delete “${entry.description}”: ${e.message}`, "error")),
    );
    showToast(`Deleted “${entry.description || "(no description)"}”`, "success", { label: "Undo", onClick: () => releaseDelete(entry.id) });
  };
}

// useSaveRule creates a rule or replaces one (edit, pause, resume, end).
// A new rule due today makes today's entry at once, so the entries and the
// Feed read again.
export function useSaveRule(kind: LedgerKind) {
  const qc = useQueryClient();
  const { isGuest } = useAuth();
  return useMutation({
    mutationFn: ({ id, rule }: { id?: string; rule: RuleInput }) => {
      if (isGuest) throw new GuestBlockedError();
      return id ? updateRule(kind, id, rule) : createRule(kind, rule);
    },
    onError: (error) => {
      if (isUnknownCategoryError(error)) qc.invalidateQueries({ queryKey: categoryListKey(kind) });
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: kind === "expense" ? budgetKeys.recurringExpenses() : budgetKeys.recurringIncomes() });
      await qc.invalidateQueries({ queryKey: recordsKey(kind) });
      // A save runs the materialize pass, which can write rule entries.
      qc.invalidateQueries({ queryKey: ruleReviewKey });
      invalidateMoneyReads(qc);
      // Today's new entry gets its Feed note.
      const records = qc.getQueryData<Entry[]>(recordsKey(kind)) ?? [];
      const fresh = records.filter((r) => r.ruleId && r.createdAt > new Date(Date.now() - 60000).toISOString());
      if (fresh.length) {
        syncBudgetNotes(
          fresh.map((r) =>
            syncRecordOf(kind, kind === "expense"
              ? ({ id: r.id, expense_date: r.date, created_at: r.createdAt } as Expense)
              : ({ id: r.id, date: r.date, created_at: r.createdAt } as Income)),
          ),
        )
          .then(() => qc.invalidateQueries({ queryKey: feedKey }))
          .catch(() => {});
      }
    },
  });
}

// ruleInput is the whole of a rule to send back with some fields changed.
export function ruleInput(r: Rule, change: Partial<RuleInput> = {}): RuleInput {
  return {
    description: r.description,
    amount: r.amount,
    currency: r.currency,
    category_id: r.categoryId,
    notes: r.notes || undefined,
    priority: r.priority,
    recurring_type: r.cadence as Cadence,
    start_date: r.startDate,
    end_date: r.endDate,
    is_active: r.active,
    ...change,
  };
}

// entryInput is the whole of an entry to save back with some fields
// changed, such as its status to skip it.
// An update without a time clears it, so the entry's own time goes along,
// read in timeZone (the owner's saved zone, where corefinance reads it).
export function entryInput(e: Entry, change: Partial<EntryInput> = {}, timeZone?: string): EntryInput {
  return {
    description: e.description,
    amount: e.amount,
    currency: e.currency,
    ...(e.conversion?.own && { own: { amount_php: e.conversion.amountPHP } }),
    date: e.date,
    time: clockOf(e.occurredAt, timeZone),
    categoryId: e.categoryId,
    priority: e.priority,
    notes: e.notes,
    marker: e.marker,
    status: e.status,
    ruleId: e.ruleId,
    shares: e.shares?.map((s) => ({ id: s.id, name: s.name, amount: s.amount })),
    ...change,
  };
}

// useSetSharePaid marks a share paid, creating its reimbursement income, or
// unpaid, deleting it (corefinance#35). It goes through the Outbox queue
// (ADR-0009), so a share ticks offline too and shows ticked at once; the
// queue sends it after the expense's create if that is still waiting.
// Online, it waits a moment for corefinance's answer, so a refusal (a
// skipped expense) is said here and the tick taken back. Demo guests go
// straight to corefinance.
export function useSetSharePaid() {
  const qc = useQueryClient();
  const { user, isGuest } = useAuth();
  const outbox = useOutbox();
  const zone = useUserTimezone().data?.timezone;
  return useMutation({
    // incomeId is the paid share's reimbursement, when unmarking it.
    mutationFn: async ({
      expenseId,
      shareId,
      paid,
      date,
      incomeId,
      name,
    }: {
      expenseId: string;
      shareId: string;
      paid: boolean;
      date?: string;
      incomeId?: string;
      name?: string;
    }): Promise<Expense | undefined> => {
      if (isGuest) throw new GuestBlockedError();
      if (!outbox.enabled || !user) return setExpenseSharePaid(expenseId, shareId, { paid, ...(date && { date }) });
      // The opposite tick still waiting cancels out: nothing is sent, and
      // no reimbursement is made only to be deleted. One already on its
      // way is taken back by the queue once it lands (undoOfSharePaid).
      const cancelled = cancelledTick(outbox.items, expenseId, shareId, paid);
      if (cancelled) {
        await outbox.discard(cancelled.key);
        return undefined;
      }
      const now = new Date();
      const item = sharePaidItem({
        account: user.id,
        expenseId,
        shareId,
        paid,
        // The day the money arrived is the day it was ticked, in the
        // owner's zone, however late it syncs.
        date: date ?? (zone ? todayIn(now, zone) : today()),
        incomeId,
        name,
        now,
        seq: nextSeq(),
      });
      await outbox.enqueue(item);
      const answer = await outbox.settled(item.key, SETTLE_MS);
      if (typeof answer === "object" && answer.state === "refused") {
        await outbox.discard(answer.key);
        throw new Error(answer.reason ?? "corefinance refused it");
      }
      return undefined;
    },
    onSuccess: (view, { expenseId, shareId, paid, incomeId }) => {
      // Through the queue, the queue applies it once sent.
      if (!view) return;
      qc.invalidateQueries({ queryKey: recordsKey("expense") });
      qc.invalidateQueries({ queryKey: recordsKey("income") });
      qc.invalidateQueries({ queryKey: budgetKeys.expenseDetail(expenseId) });
      invalidateMoneyReads(qc);
      // The reimbursement is a budget record, so it has a Feed note
      // (coreban ADR-0005): placed now when it is made, dropped with it when
      // the share is unmarked. A failure only delays it to the Feed's next
      // sync.
      const made = view.shares?.find((s) => s.id === shareId)?.income_id;
      const note = paid
        ? made
          ? fetchIncome(made).then((income) => syncBudgetNotes([syncRecordOf("income", income)]))
          : Promise.resolve()
        : incomeId
          ? deleteBudgetNote("income", incomeId)
          : Promise.resolve();
      void note.catch(() => {}).finally(() => qc.invalidateQueries({ queryKey: feedKey }));
    },
  });
}

// useToggleSkip skips a rule entry for its date alone, or undoes that
// (skipStatus), from any page: the Feed, an entry's popup, "New from your
// rules". It says what went wrong itself and resolves whether it worked.
export function useToggleSkip() {
  const qc = useQueryClient();
  const { showToast } = useToast();
  const saveExpense = useSaveEntry("expense");
  const saveIncome = useSaveEntry("income");
  const zone = useUserTimezone().data?.timezone;
  const toggle = async (e: Entry): Promise<boolean> => {
    const save = e.kind === "expense" ? saveExpense : saveIncome;
    try {
      await save.mutateAsync({ id: e.id, input: entryInput(e, { status: skipStatus(e.status) }, zone), original: e });
      // The note shows the record's new status even if its sync is slow.
      qc.invalidateQueries({ queryKey: feedKey });
      return true;
    } catch (err) {
      showToast(saveFailureMessage(err, "Couldn't do that: ", editToPickCategory("entry")), "error");
      return false;
    }
  };
  return { toggle, pending: saveExpense.isPending || saveIncome.isPending };
}

// tagsOf names the tags of an entry.
export function tagsOf(ids: string[] | undefined, tags: Tag[] | undefined): Tag[] {
  if (!ids?.length || !tags) return [];
  const byId = new Map(tags.map((t) => [t.id, t]));
  return ids.map((id) => byId.get(id)).filter((t): t is Tag => !!t);
}
