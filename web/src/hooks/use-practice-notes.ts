import { useMemo } from "react";
import { type QueryClient, useQuery } from "@tanstack/react-query";
import { useOutbox } from "@/contexts/outbox-context";
import { feedKey, searchFeed } from "@/lib/feed";
import { PRACTICE_TAG, type PracticeNote, practiceNoteOf } from "@/lib/speaking";
import type { FeedPage, Note } from "@/types/feed";

export interface ShownPracticeNote extends PracticeNote {
  id: string;
  at: string;
}

export const practiceNotesKey = [...feedKey, "practice"];

// usePracticeNotes is the owner's notes from the speaking games
// (coregateway#225), newest first: the Feed's, with any still waiting in
// the Outbox, so one just written shows offline too.
export function usePracticeNotes() {
  const outbox = useOutbox();
  const query = useQuery({
    queryKey: practiceNotesKey,
    queryFn: () => searchFeed(PRACTICE_TAG, []),
    staleTime: 60_000,
    retry: false,
  });
  const notes = useMemo(() => {
    const out = new Map<string, ShownPracticeNote>();
    for (const i of outbox.items) {
      if (i.kind !== "note" || i.state === "refused") continue;
      const body = i.body as { id: string; text: string; posted_at: string };
      const note = practiceNoteOf(body.text ?? "");
      if (note) out.set(body.id, { ...note, id: body.id, at: body.posted_at });
    }
    for (const n of query.data?.notes ?? []) {
      const note = n.archived_at ? null : practiceNoteOf(n.text);
      if (note) out.set(n.id, { ...note, id: n.id, at: n.posted_at });
    }
    // coreban writes times in the owner's zone, this device in UTC: compare
    // them as times, not text.
    return [...out.values()].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  }, [outbox.items, query.data]);
  return { notes, isLoading: query.isLoading, failed: query.isError };
}

// keptPracticeNote puts a note just written into the notes this device last
// loaded, so it shows once the Outbox has sent it too, before a reload.
export function keptPracticeNote(queryClient: QueryClient, note: { id: string; text: string; posted_at: string }) {
  const shown: Note = { ...note, link: null, archived_at: null, origin: "feed", created_at: note.posted_at, updated_at: note.posted_at };
  queryClient.setQueryData<FeedPage>(practiceNotesKey, (page) =>
    page ? { ...page, notes: [shown, ...page.notes.filter((n) => n.id !== note.id)] } : { notes: [shown], older: null },
  );
}
