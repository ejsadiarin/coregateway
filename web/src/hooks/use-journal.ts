import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import {
  fetchJournalStatus,
  journalKeys,
  journalWriteItem,
  NAME_RULE,
  newEntry,
  validName,
  writeJournalEntry,
  type JournalEntry,
} from "@/lib/journal";
import { SETTLE_MS } from "@/lib/outbox";
import { nextSeq } from "@/lib/outbox-notes";
import { useAuth } from "@/contexts/auth-context";
import { useOutbox } from "@/contexts/outbox-context";
import { useUserTimezone } from "@/hooks/use-user-timezone";

// useJournalStatus is whether this admin holds the journal (coregateway#177).
// Kept as last-seen data, so Pages shows the journal offline too.
export function useJournalStatus() {
  const { isAdmin, isGuest } = useAuth();
  return useQuery({
    queryKey: journalKeys.status,
    queryFn: fetchJournalStatus,
    enabled: isAdmin && !isGuest,
    retry: false,
  });
}

export const journalLink = (name: string) => `/dashboard/feed/journal/${encodeURIComponent(name)}`;

// useNewJournalEntry makes an entry from Templater's template, titled as
// asked, through the Outbox queue, and opens it to write in.
export function useNewJournalEntry(entries: JournalEntry[]) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const outbox = useOutbox();
  const zone = useUserTimezone().data?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  return useMutation({
    mutationFn: async (title: string): Promise<string> => {
      const t = title.trim();
      if (!t) throw new Error("Give the entry a title.");
      const { name, text } = newEntry(t, new Date(), zone);
      if (!validName(t) || !validName(name)) throw new Error(NAME_RULE);
      if (entries.some((e) => e.name.toLowerCase() === name.toLowerCase())) {
        throw new Error(`There is already an entry named “${name}”.`);
      }
      if (!outbox.enabled || !user) {
        const done = await writeJournalEntry(name, text, null);
        queryClient.setQueryData(journalKeys.entry(name), done.entry);
      } else {
        const item = journalWriteItem({ account: user.id, name, text, base: null, queue: outbox.items, now: new Date(), seq: nextSeq() });
        await outbox.enqueue(item);
        const r = await outbox.settled(item.key, SETTLE_MS);
        if (r !== "sent" && r !== "waiting" && r.state === "refused") {
          await outbox.discard(item.key);
          throw new Error(r.reason || "Couldn't make the entry");
        }
      }
      void queryClient.invalidateQueries({ queryKey: ["journal", "entries"] });
      return name;
    },
    onSuccess: (name) => navigate(journalLink(name), { state: { back: "Journal", fresh: true } }),
  });
}
