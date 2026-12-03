import { useMemo, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { ArrowLeft, Archive, FileMinus, FilePlus2, Pencil } from "lucide-react";
import {
  editNoteText,
  feedKey,
  fetchNote,
  isFeedData,
  MAX_NOTE_LENGTH,
  noteKey,
  replaceNote,
  setNotePage,
  type FeedData,
} from "@/lib/feed";
import { pageBody, pageTitle } from "@/lib/note-page";
import { MarkdownEditor } from "@/components/markdown/markdown-editor";
import { NoteMarkdown } from "@/components/markdown/note-markdown";
import { notePageItem, noteTextItem, type EditShows } from "@/lib/outbox-edits";
import { NOTE_EDIT_KINDS, nextSeq, withQueuedEdits } from "@/lib/outbox-notes";
import { AttachmentGrid, AttachmentViewer } from "./attachments";
import { useAuth } from "@/contexts/auth-context";
import { useOutbox } from "@/contexts/outbox-context";
import { usePageTitle } from "@/components/layout/page-title";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { Note } from "@/types/feed";

// A note made a page (#134), read and edited on its own screen. It opens
// at once from the Feed's copy, offline too, then reads coreban's, with
// any changes still waiting in the Outbox queue shown on it.

// cachedNote is the note as a Feed view already holds it.
function cachedNote(queryClient: QueryClient, id: string): Note | undefined {
  for (const [, data] of queryClient.getQueriesData<FeedData>({ queryKey: feedKey })) {
    if (!isFeedData(data)) continue;
    for (const feedPage of data.pages) {
      const found = feedPage.notes.find((n) => n.id === id);
      if (found) return found;
    }
  }
  return undefined;
}

// shownEverywhere puts a changed note in this page's query and every Feed
// view that has it.
function shownEverywhere(queryClient: QueryClient, note: Note) {
  queryClient.setQueryData(noteKey(note.id), note);
  queryClient.setQueriesData<FeedData>({ queryKey: feedKey, predicate: (q) => isFeedData(q.state.data) }, (d) =>
    replaceNote(d, note),
  );
}

export default function NotePage() {
  const { noteId = "" } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  // Where the reader came from, when it was the Feed or Pages: Back returns
  // there as it was. Opened by its link, Back goes to the Feed.
  const cameFrom = (location.state as { back?: "Feed" | "Pages" } | null)?.back;
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const outbox = useOutbox();
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [viewing, setViewing] = useState<number | null>(null);

  const query = useQuery({
    queryKey: noteKey(noteId),
    queryFn: () => fetchNote(noteId),
    initialData: () => cachedNote(queryClient, noteId),
    initialDataUpdatedAt: 0,
    // A note that isn't there won't be on a second try.
    retry: (count, e) => count < 2 && !/not found/i.test(e.message),
  });
  const queuedEdits = useMemo(() => outbox.items.filter((i) => NOTE_EDIT_KINDS.has(i.kind)), [outbox.items]);
  const note = useMemo(
    () => (query.data ? withQueuedEdits(query.data, queuedEdits) : undefined),
    [query.data, queuedEdits],
  );
  usePageTitle(note ? pageTitle(note.text) : undefined);

  const back = () => (cameFrom ? navigate(-1) : navigate("/dashboard/feed"));
  const backLabel = cameFrom ?? "Feed";

  const save = useMutation({
    mutationFn: async ({ note, text }: { note: Note; text: string }): Promise<Note> => {
      if (!outbox.enabled || !user) return editNoteText(note.id, text);
      const now = new Date();
      await outbox.enqueue(noteTextItem({ account: user.id, note, text, now, seq: nextSeq() }));
      return { ...note, text, updated_at: now.toISOString() };
    },
    onSuccess: (saved) => {
      shownEverywhere(queryClient, saved);
      setDraft(null);
    },
    onError: (e: Error) => setError(e.message || "Couldn't save this page"),
  });

  // Removing the page goes back to the Feed, where the note is whole
  // again; a note opened here by its link can be made a page in place.
  const setPage = useMutation({
    mutationFn: async ({ note, page }: { note: Note; page: boolean }): Promise<Note> => {
      if (!outbox.enabled || !user) return setNotePage(note.id, page);
      const item = notePageItem({ account: user.id, note, page, now: new Date(), seq: nextSeq() });
      await outbox.enqueue(item);
      return (item.shows as EditShows).note!;
    },
    onSuccess: (saved) => {
      shownEverywhere(queryClient, saved);
      if (!saved.page_made_at) back();
    },
    onError: (e: Error) => setError(e.message || "Couldn't change this page"),
  });

  // A note showing a linked record has no text of its own to be a page.
  if (!note || note.link) {
    return (
      <div className="mx-auto w-full max-w-3xl px-4 py-8 md:px-8">
        <BackButton onClick={back} label={backLabel} />
        {note || query.isError ? (
          <div className="mt-10 grid justify-items-start gap-3">
            <h1 className="text-xl font-semibold">This page isn't here</h1>
            <p className="text-sm text-muted-foreground">
              {note ? "This note shows a linked record, so it can't be a page." : query.error?.message}
            </p>
            <Button asChild variant="outline" className="min-h-11">
              <Link to="/dashboard/feed">Go to the Feed</Link>
            </Button>
          </div>
        ) : (
          <div role="status" aria-label="Loading page" className="mt-10 grid gap-3">
            <div className="h-9 w-2/3 animate-pulse rounded bg-muted" />
            <div className="h-4 w-full animate-pulse rounded bg-muted/50" />
            <div className="h-4 w-5/6 animate-pulse rounded bg-muted/50" />
          </div>
        )}
      </div>
    );
  }

  const archived = !!note.archived_at;
  const body = pageBody(note.text);
  const posted = new Date(note.posted_at);
  const tooLong = draft !== null && draft.length > MAX_NOTE_LENGTH;
  const submit = () => {
    if (draft === null || save.isPending || tooLong || !draft.trim()) return;
    if (draft.trim() === note.text.trim()) return setDraft(null);
    setError("");
    save.mutate({ note, text: draft });
  };

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-24 pt-6 md:px-8 md:pt-8">
      <div className="flex items-center justify-between gap-2">
        <BackButton onClick={back} label={backLabel} />
        {draft === null && !archived && (
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              className="min-h-11 gap-2 text-muted-foreground"
              onClick={() => {
                setError("");
                setPage.mutate({ note, page: !note.page_made_at });
              }}
              disabled={setPage.isPending || (!note.page_made_at && !note.text)}
            >
              {note.page_made_at ? (
                <FileMinus className="h-4 w-4" aria-hidden />
              ) : (
                <FilePlus2 className="h-4 w-4" aria-hidden />
              )}
              {note.page_made_at ? "Remove page" : "Make a page"}
            </Button>
            <Button
              variant="outline"
              className="min-h-11 gap-2"
              onClick={() => {
                setError("");
                setDraft(note.text);
              }}
            >
              <Pencil className="h-4 w-4" aria-hidden />
              Edit
            </Button>
          </div>
        )}
      </div>

      {archived && (
        <p className="mt-6 flex items-center gap-2 rounded-lg border border-dashed border-border px-3 py-2 text-sm text-muted-foreground">
          <Archive className="h-4 w-4 shrink-0" aria-hidden />
          This note is archived. Restore it from the Feed's Archived view to edit it.
        </p>
      )}
      {error && (
        <p role="alert" className="mt-6 text-sm text-destructive">
          {error}
        </p>
      )}

      {draft !== null ? (
        <form
          className="mt-6 grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <MarkdownEditor
            value={draft}
            onChange={setDraft}
            onKey={(e) => {
              if (e.key === "Escape") {
                setDraft(null);
                return true;
              }
              if (e.key !== "Enter" || !(e.metaKey || e.ctrlKey)) return false;
              submit();
              return true;
            }}
            label="Page text"
            className="px-4 py-3 text-base leading-7 md:text-base"
            contentClassName="min-h-[60vh] [&_.cm-content]:min-h-[60vh]"
            autoFocus
          />
          <div className="flex items-center justify-between gap-2">
            <p
              className={cn(
                "font-mono text-[10px] uppercase tabular-nums tracking-[0.12em] text-muted-foreground",
                tooLong && "text-destructive",
              )}
            >
              {draft.length} / {MAX_NOTE_LENGTH} · Ctrl+Enter saves
            </p>
            <div className="flex gap-2">
              <Button type="button" variant="ghost" className="min-h-11" onClick={() => setDraft(null)}>
                Cancel
              </Button>
              <Button type="submit" className="min-h-11" disabled={save.isPending || tooLong || !draft.trim()}>
                Save
              </Button>
            </div>
          </div>
        </form>
      ) : (
        <article className="mt-8">
          <p className="font-mono text-[10px] uppercase tabular-nums tracking-[0.18em] text-muted-foreground">
            <time dateTime={note.posted_at}>{format(posted, "MMM d, yyyy · h:mm a")}</time>
          </p>
          <h1 className="mt-2 break-words text-3xl font-semibold tracking-tight md:text-4xl">{pageTitle(note.text)}</h1>
          {note.attachments?.length ? (
            <div className="mt-6">
              <AttachmentGrid attachments={note.attachments} onOpen={setViewing} />
              <AttachmentViewer
                attachments={note.attachments}
                index={viewing}
                onIndex={setViewing}
                onClose={() => setViewing(null)}
              />
            </div>
          ) : null}
          {body && (
            <NoteMarkdown
              text={body}
              className="mt-6 text-base leading-7 [&_h1]:mt-6 [&_h1]:text-2xl [&_h2]:mt-5 [&_h2]:text-xl [&_h3]:mt-4 [&_h3]:text-lg [&_p]:my-3"
            />
          )}
        </article>
      )}
    </div>
  );
}

function BackButton({ onClick, label }: { onClick: () => void; label: "Feed" | "Pages" }) {
  return (
    <Button
      variant="ghost"
      className="-ml-3 min-h-11 gap-2 text-muted-foreground"
      onClick={onClick}
      aria-label={label === "Feed" ? "Back to the Feed" : "Back to Pages"}
    >
      <ArrowLeft className="h-4 w-4" aria-hidden />
      {label}
    </Button>
  );
}
