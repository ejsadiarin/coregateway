import { useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/contexts/auth-context";
import { useToast } from "@/components/ui/toast";
import { budgetKeys, GuestBlockedError } from "@/hooks/use-budget";
import { messagesKey } from "@/lib/messages";
import { dismissNudge, fetchOutlook, tellNudge, without, type Outlook } from "@/lib/outlook";
import { useWeekStart } from "@/lib/week-start";

export function useOutlook() {
  const weekStart = useWeekStart();
  return useQuery<Outlook>({
    queryKey: [...budgetKeys.outlookRoot(), { weekStart }],
    queryFn: () => fetchOutlook(weekStart),
    staleTime: 60_000,
    retry: 1,
  });
}

// useOutlookWrite runs a write to the plan or a trip, then reads the outlook
// again. It answers whether it was saved; if not, it has said why.
export function useOutlookWrite() {
  const queryClient = useQueryClient();
  const { isGuest } = useAuth();
  const { showToast } = useToast();
  const mutation = useMutation({
    mutationFn: async (write: () => Promise<void>) => {
      if (isGuest) throw new GuestBlockedError();
      await write();
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: budgetKeys.outlookRoot() }),
  });
  const save = async (write: () => Promise<void>) => {
    try {
      await mutation.mutateAsync(write);
      return true;
    } catch (e) {
      showToast(e instanceof TypeError ? "You're offline. Try again when you're connected." : (e as Error).message, "error");
      return false;
    }
  };
  return { save, saving: mutation.isPending };
}

// useDismiss takes a nudge away at once, and on every device.
export function useDismiss() {
  const queryClient = useQueryClient();
  const { save } = useOutlookWrite();
  return (key: string) => {
    queryClient.setQueriesData<Outlook>({ queryKey: budgetKeys.outlookRoot() }, (o) => o && without(o, key));
    void save(() => dismissNudge(key));
  };
}

const TOLD = "money:told";
const readTold = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(TOLD) ?? "[]") as string[];
  } catch {
    return [];
  }
};

// useTellNudges passes each new nudge on to coreban, which keeps it and
// pushes it to the owner's phone, once for all their devices. This device
// remembers what it has passed on only to spare asking again.
export function useTellNudges() {
  const { user, isGuest } = useAuth();
  const queryClient = useQueryClient();
  const { data, isFetchedAfterMount } = useOutlook();
  useEffect(() => {
    // Not from last-seen data: what it says may be long settled.
    if (!data || !user || isGuest || !isFetchedAfterMount) return;
    const told = readTold();
    const fresh = data.nudges.filter((n) => !told.includes(`${user.id}|${n.key}`));
    if (fresh.length === 0) return;
    void (async () => {
      const done: string[] = [];
      for (const n of fresh) {
        // One that fails is tried again with the next read.
        await tellNudge(n).then(() => done.push(`${user.id}|${n.key}`), () => {});
      }
      if (done.length === 0) return;
      try {
        localStorage.setItem(TOLD, JSON.stringify([...new Set([...readTold(), ...done])].slice(-100)));
      } catch {
        // Told again next time; coreban keeps it once.
      }
      void queryClient.invalidateQueries({ queryKey: messagesKey });
    })();
  }, [data, user, isGuest, isFetchedAfterMount, queryClient]);
}
