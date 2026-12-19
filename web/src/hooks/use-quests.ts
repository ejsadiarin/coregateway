import { useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/contexts/auth-context";
import { useOutbox } from "@/contexts/outbox-context";
import { useToday } from "@/hooks/use-today";
import { apiBaseUrl } from "@/lib/api";
import type { OutboxItem } from "@/lib/outbox";
import { nextSeq } from "@/lib/outbox-notes";
import {
  type QuestEdit, STARTERS, fetchQuestSummary, fetchQuests, newQuest, questCreateItem, questDayItem, questDeleteItem,
  questEditItem, questKeys, partsOf, tally, withQueuedQuests, withToday,
} from "@/lib/quests";
import type { Quest, QuestFields } from "@/types/quest";

// useQuests is the owner's quests as this device has them, its own waiting
// writes included, and the ways to change them.
export function useQuests() {
  const { user } = useAuth();
  const outbox = useOutbox();
  const queryClient = useQueryClient();
  const today = useToday();
  const query = useQuery({ queryKey: questKeys.list(), queryFn: fetchQuests, staleTime: 60_000, retry: false });
  const kept = useMemo(() => withQueuedQuests(query.data, outbox.items), [query.data, outbox.items]);
  // With none kept, the five defaults stand in. They are kept, under these
  // ids, together with the first change to any of them.
  const defaults = useMemo(() => STARTERS.map((f, i) => newQuest(f, i + 1, today, new Date())), [today]);
  const untouched = kept?.length === 0;
  const quests = untouched ? defaults : kept;

  const made = () => ({ account: user?.id ?? "", now: new Date(), seq: nextSeq() });
  const send = async (writes: OutboxItem[], without?: Quest) => {
    const first = untouched ? defaults.filter((q) => q !== without).map((q) => questCreateItem(made(), q)) : [];
    const items = [...first, ...writes];
    if (outbox.enabled) return outbox.enqueueAll(items);
    // The demo account has no queue: straight to coreban.
    for (const i of items) {
      await fetch(`${apiBaseUrl}${i.path}`, {
        method: i.method,
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(i.body),
      });
    }
    await queryClient.invalidateQueries({ queryKey: questKeys.all });
  };

  return {
    quests,
    today,
    isLoading: query.isLoading,
    // Shown only when there is nothing to show instead.
    failed: query.isError && !quests,
    retry: () => void query.refetch(),
    setProgress: (quest: Quest, progress: number) => send([questDayItem(made(), quest, today, progress)]),
    // A quest with parts: each part's count today.
    setParts: (quest: Quest, counts: number[]) =>
      send([questDayItem(made(), quest, today, tally(partsOf(quest), counts), counts)]),
    add: (fields: QuestFields[]) => {
      const last = Math.max(0, ...(quests ?? []).map((q) => q.position));
      return send(
        fields.map((f, i) => {
          const m = made();
          return questCreateItem(m, newQuest(f, last + 1 + i, today, m.now));
        }),
      );
    },
    edit: (quest: Quest, edit: QuestEdit) =>
      Object.keys(edit).length > 0 ? send([questEditItem(made(), quest, edit)]) : Promise.resolve(),
    remove: (quest: Quest) => (untouched ? send([], quest) : send([questDeleteItem(made(), quest)])),
    discard: (quest: Quest) =>
      Promise.all(
        outbox.items
          .filter((i) => i.state === "refused" && (i.shows as { quest?: Quest } | undefined)?.quest?.id === quest.id)
          .map((i) => outbox.discard(i.key)),
      ),
  };
}

// useQuestSummary is the last 30 days, with today as this device has it.
export function useQuestSummary() {
  const { quests, today } = useQuests();
  const query = useQuery({ queryKey: questKeys.summary(), queryFn: fetchQuestSummary, staleTime: 60_000, retry: false });
  const summary = useMemo(
    () => (query.data && quests ? withToday(query.data, quests, today) : query.data),
    [query.data, quests, today],
  );
  return { summary, isLoading: query.isLoading, failed: query.isError && !query.data, retry: () => void query.refetch() };
}
