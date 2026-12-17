import { useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { type Messages, fetchMessages, markMessagesRead, messagesKey, withRead } from "@/lib/messages";

const recentKey = [...messagesKey, "recent"];

// useMessages is the owner's newest messages, read again every minute while
// Core is open, and at once when a push reaches it.
export function useMessages() {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: recentKey,
    queryFn: () => fetchMessages(),
    staleTime: 60_000,
    refetchInterval: 60_000,
    retry: false,
  });
  const read = useCallback(
    async (ids: string[]) => {
      if (ids.length === 0) return;
      const at = new Date().toISOString();
      await queryClient.cancelQueries({ queryKey: messagesKey });
      queryClient.setQueriesData<Messages>({ queryKey: messagesKey }, (d) => d && withRead(d, ids, at));
      // Offline it stays read here only until the next load.
      await markMessagesRead(ids).catch(() => {});
    },
    [queryClient],
  );
  return { ...query, messages: query.data?.messages ?? [], unread: query.data?.unread ?? 0, read };
}

// useAllMessages is every message kept.
export const useAllMessages = () =>
  useQuery({ queryKey: [...messagesKey, "all"], queryFn: () => fetchMessages(500), retry: false });
