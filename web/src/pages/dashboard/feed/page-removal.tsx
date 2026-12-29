import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { deleteNote, feedKey, isFeedData, noteKey, removeNote, replaceNote, setNoteArchived, type FeedData } from "@/lib/feed";
import { pageTitle } from "@/lib/note-page";
import { noteArchivedItem, noteDeletedItem, type EditShows } from "@/lib/outbox-edits";
import { nextSeq } from "@/lib/outbox-notes";
import { useAuth } from "@/contexts/auth-context";
import { useOutbox } from "@/contexts/outbox-context";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useToast } from "@/components/ui/toast";
import type { Note } from "@/types/feed";

// usePageRemoval puts a page away, from its own screen or the Pages list
// (coregateway#290). Deleting is for good, its files with it, so it asks
// first and offers the archive instead; archiving can be undone from its
// toast. Both go through the Outbox queue like any change to a note. dialog
// is what asks; onGone runs once the page is out of the way.
export function usePageRemoval(onGone?: (note: Note) => void) {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const outbox = useOutbox();
  const { showToast } = useToast();
  // Kept while the dialog closes, so its words don't change on the way out.
  const [asked, setAsked] = useState<Note | null>(null);
  const [open, setOpen] = useState(false);
  const everywhere = (f: (data: FeedData | undefined) => FeedData | undefined) =>
    queryClient.setQueriesData<FeedData>({ queryKey: feedKey, predicate: (q) => isFeedData(q.state.data) }, f);
  const failed = (e: Error) => showToast(e.message || "Couldn't change this page", "error");

  const setArchived = async (note: Note, archived: boolean): Promise<Note> => {
    if (!outbox.enabled || !user) return setNoteArchived(note.id, archived);
    const item = noteArchivedItem({ account: user.id, note, archived, now: new Date(), seq: nextSeq() });
    await outbox.enqueue(item);
    return (item.shows as EditShows).note!;
  };
  const show = (note: Note) => {
    everywhere((d) => replaceNote(d, note));
    queryClient.setQueryData(noteKey(note.id), note);
  };
  const archive = useMutation({
    mutationFn: (note: Note) => setArchived(note, true),
    onSuccess: (done) => {
      show(done);
      onGone?.(done);
      showToast("Page archived", "success", {
        label: "Undo",
        onClick: () => void setArchived(done, false).then(show, failed),
      });
    },
    onError: failed,
  });
  const erase = useMutation({
    mutationFn: async (note: Note) => {
      if (!outbox.enabled || !user) return deleteNote(note.id);
      await outbox.enqueue(noteDeletedItem({ account: user.id, note, now: new Date(), seq: nextSeq() }));
    },
    onSuccess: (_, note) => {
      onGone?.(note);
      everywhere((d) => removeNote(d, note.id));
      queryClient.removeQueries({ queryKey: noteKey(note.id), type: "inactive" });
      showToast("Page deleted", "success");
    },
    onError: failed,
  });

  const files = asked?.attachments?.length ?? 0;
  const dialog = (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete this page?</AlertDialogTitle>
          <AlertDialogDescription className="break-words">
            {`“${asked ? pageTitle(asked.text) : ""}”${files ? ` and its ${files === 1 ? "file" : `${files} files`}` : ""} will be gone for good, from the Feed too. Archive it to keep it out of the way instead.`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="min-h-11">Cancel</AlertDialogCancel>
          <AlertDialogAction
            className="mt-2 min-h-11 border border-input bg-transparent sm:mt-0 text-foreground hover:bg-muted"
            onClick={() => asked && archive.mutate(asked)}
          >
            Archive instead
          </AlertDialogAction>
          <AlertDialogAction
            className="min-h-11 bg-destructive text-destructive-foreground hover:bg-destructive/90"
            onClick={() => asked && erase.mutate(asked)}
          >
            Delete page
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
  return {
    askDelete: (note: Note) => {
      setAsked(note);
      setOpen(true);
    },
    archive: (note: Note) => archive.mutate(note),
    dialog,
  };
}
