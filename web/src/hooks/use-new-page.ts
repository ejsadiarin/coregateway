import { useNavigate } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { noteKey, postNote, setNotePage } from "@/lib/feed";
import { NEW_PAGE_TEXT } from "@/lib/note-page";
import { notePageItem, type EditShows } from "@/lib/outbox-edits";
import { nextSeq, noteItem, queuedNote } from "@/lib/outbox-notes";
import { newId } from "@/lib/new-id";
import { useAuth } from "@/contexts/auth-context";
import { useOutbox } from "@/contexts/outbox-context";
import type { Note } from "@/types/feed";

// useNewPage makes a page and opens it to write in. It is a note in the
// Feed, posted through the Outbox queue like any other, so it works
// offline; the page opens from the copy kept for it until coreban has it.

export function useNewPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const outbox = useOutbox();
  return useMutation({
    mutationFn: async (): Promise<Note> => {
      if (!outbox.enabled || !user) {
        const note = await postNote({ text: NEW_PAGE_TEXT });
        return setNotePage(note.id, true);
      }
      const post = noteItem({
        account: user.id,
        id: newId(),
        text: NEW_PAGE_TEXT,
        now: new Date(),
        seq: nextSeq(),
        queued: new Set()
      });
      await outbox.enqueue(post);
      const page = notePageItem({
        account: user.id,
        note: queuedNote(post),
        page: true,
        now: new Date(),
        seq: nextSeq()
      });
      await outbox.enqueue(page);
      return (page.shows as EditShows).note!;
    },
    onSuccess: (note) => {
      queryClient.setQueryData(noteKey(note.id), note);
      navigate(`/dashboard/feed/pages/${note.id}`, { state: { back: 'Pages', fresh: true } });
    }
  });
}
