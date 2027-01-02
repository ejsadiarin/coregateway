import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { ArrowLeft, Archive, FileMinus, FilePlus2, MessageSquareText, MoreHorizontal, Paperclip, Trash2 } from "lucide-react";
import {
  editNoteFront,
  editNoteText,
  feedKey,
  fetchNote,
  isFeedData,
  noteLimit,
  MAX_PAGE_LENGTH,
  longerThan,
  noteKey,
  replaceNote,
  setNotePage,
  type FeedData,
} from "@/lib/feed";
import { NEW_PAGE_TEXT, pageTitle } from "@/lib/note-page";
import {
  frontAsText,
  frontFromText,
  frontProblem,
  frontWithDate,
  frontWithTags,
  pageDate,
  pageTags,
  postedWith,
} from "@/lib/page-front";
import { whenOf } from "@/lib/journal";
import { wallNowIn } from "@/lib/kanban-schedule";
import { splitPage, withBody, withTitle } from "@/lib/page-text";
import { ATTACH_ACCEPT, isMedia } from "@/lib/attachments";
import type { Embed } from "@/lib/markdown-embeds";
import { embedText, linkedNames } from "@/lib/page-attachments";
import { attachToPage } from "@/lib/page-upload";
import { useVimSettings } from "@/lib/vim-settings";
import { MarkdownEditor, type MarkdownEditorHandle } from "@/components/markdown/markdown-editor";
import { noteFrontItem, notePageItem, noteTextItem, type EditShows } from "@/lib/outbox-edits";
import { NOTE_EDIT_KINDS, nextSeq, withQueuedEdits } from "@/lib/outbox-notes";
import { AttachmentGrid, AttachmentViewer } from "./attachments";
import { ConflictNotice } from "./conflict-notice";
import { usePageRemoval } from "./page-removal";
import { PropertiesBox, PropertiesLine } from "./properties";
import { useProperties } from "@/hooks/use-properties";
import { useUserTimezone } from "@/hooks/use-user-timezone";
import { useAuth } from "@/contexts/auth-context";
import { useOutbox } from "@/contexts/outbox-context";
import { usePageTitle } from "@/components/layout/page-title";
import { Button } from "@/components/ui/button";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import type { Note } from "@/types/feed";

// A note made a page (#134), read and edited in place (#137). It opens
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

// How long typing pauses before a page saves.
const SAVE_AFTER_MS = 900;

export default function NotePage() {
  const { noteId = "" } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  // Where the reader came from, when it was the Feed or Pages: Back returns
  // there as it was. Opened by its link, Back goes to the Feed.
  const cameFrom = (location.state as { back?: "Feed" | "Pages" } | null)?.back;
  // A page just started from Pages (#143) opens with the cursor in its
  // empty title.
  const fresh = !!(location.state as { fresh?: boolean } | null)?.fresh;
  const editor = useRef<MarkdownEditorHandle>(null);
  const queryClient = useQueryClient();
  const { user, isAdmin } = useAuth();
  const filePicker = useRef<HTMLInputElement>(null);
  const vimSettings = useVimSettings();
  const outbox = useOutbox();
  const [error, setError] = useState("");
  const [viewing, setViewing] = useState<number | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);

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

  // The page is its editor (#137): draft is what is on screen, saved what
  // was last sent. A change from elsewhere comes in only while there is
  // nothing unsaved here.
  const [draft, setDraft] = useState<string | null>(null);
  const saved = useRef<string | null>(null);
  useEffect(() => {
    if (!note) return;
    // coreban keeps text trimmed: only a real change elsewhere comes in,
    // never a just-typed line break taken off.
    if (draft === null || draft === saved.current) {
      if (note.text.trim() !== (saved.current ?? "").trim()) {
        saved.current = note.text;
        setDraft(note.text);
      }
    }
  }, [note, draft]);
  const text = draft ?? note?.text ?? "";
  const { title, body } = useMemo(() => splitPage(text), [text]);
  // The title as typed, while its box has the cursor: "Untitled page", or a
  // heading's marks, would otherwise vanish halfway through typing them.
  const [typedTitle, setTypedTitle] = useState<string | null>(null);
  const titleBox = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = titleBox.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  });
  const shown = !!note && !note.link;
  useEffect(() => {
    if (fresh && shown) titleBox.current?.focus();
  }, [fresh, shown]);
  usePageTitle(note ? pageTitle(text) : undefined);

  // The images and videos the text embeds show in the editor; the grid
  // shows the attachments the text doesn't link (coregateway#166).
  const embeds = useMemo(
    () =>
      new Map<string, Embed>(
        (note?.attachments ?? [])
          .filter(isMedia)
          .map((a) => [a.filename.toLowerCase(), { name: a.filename, kind: a.kind as Embed["kind"], url: a.url, poster: a.poster_url }]),
      ),
    [note?.attachments],
  );
  const linked = useMemo(() => linkedNames(text), [text]);
  const loose = useMemo(
    () => (note?.attachments ?? []).filter((a) => !linked.has(a.filename.toLowerCase())),
    [note?.attachments, linked],
  );

  const back = () => (cameFrom ? navigate(-1) : navigate("/dashboard/feed"));
  const backLabel = cameFrom ?? "Feed";

  // sendText saves a page's text through the Outbox queue, or straight to
  // coreban without one, and shows it wherever the note is.
  const sendText = async (note: Note, text: string): Promise<Note> => {
    let done: Note;
    if (!outbox.enabled || !user) done = await editNoteText(note.id, text, note.text);
    else {
      const now = new Date();
      await outbox.enqueue(noteTextItem({ account: user.id, note, text, now, seq: nextSeq() }));
      done = { ...note, text, updated_at: now.toISOString() };
    }
    shownEverywhere(queryClient, done);
    return done;
  };
  // sending is the last write of this page: one of its properties goes after it.
  const sending = useRef<Promise<unknown>>(Promise.resolve());
  const save = useMutation({
    mutationFn: ({ note, text }: { note: Note; text: string }) => {
      const sent = sendText(note, text);
      sending.current = sent.catch(() => {});
      return sent;
    },
    onError: (e: Error, { text }) => {
      // Not saved: it saves again with the next change.
      if (saved.current === text) saved.current = null;
      setError(e.message || "Couldn't save this page");
    },
  });

  // flush saves what is on screen, if it differs from what was saved and
  // can be saved: some text, within a page's length.
  // Leaving the page saves without the page there to show how it went.
  const latest = useRef({ note, draft, save, sendText });
  latest.current = { note, draft, save, sendText };
  // Set once the page is archived or deleted: nothing of it is saved after.
  const gone = useRef(false);
  const flush = useRef((leaving = false) => {
    if (gone.current) return;
    const { note, draft, save, sendText } = latest.current;
    if (!note || draft === null || note.archived_at || note.link) return;
    const trimmed = draft.trim();
    if (trimmed === (saved.current ?? "").trim() || !trimmed || longerThan(trimmed, MAX_PAGE_LENGTH)) return;
    saved.current = draft;
    if (leaving) return void sendText(note, draft).catch(() => {});
    setError("");
    save.mutate({ note, text: draft });
  }).current;

  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const change = (edit: (text: string) => string) => {
    // From the newest text, not the one last drawn: the title and the
    // content are typed in turn, and each keeps the other's.
    const next = edit(latest.current.draft ?? latest.current.note?.text ?? "");
    latest.current.draft = next;
    setDraft(next);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => flush(), SAVE_AFTER_MS);
  };
  // Leaving the page, or the tab going away, saves at once.
  useEffect(() => {
    const away = () => document.visibilityState === "hidden" && flush();
    document.addEventListener("visibilitychange", away);
    return () => {
      document.removeEventListener("visibilitychange", away);
      if (timer.current) clearTimeout(timer.current);
      flush(true);
    };
  }, [flush]);

  // The page's properties (#299), kept beside its text: an edit of one
  // saves at once, after any typing still waiting, and sends no text.
  const properties = useProperties(noteId);
  const zone = useUserTimezone().data?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  // The last properties sent, until the note shows them: a second edit
  // made at once starts from them.
  const frontSent = useRef<string | null>(null);
  if (frontSent.current !== null && note?.front === frontSent.current) frontSent.current = null;
  const editFront = async (edit: (front: string) => string) => {
    if (!note || note.front === undefined || note.archived_at) return;
    const before = frontSent.current ?? note.front;
    const front = edit(before);
    if (front === before) return;
    const problem = frontProblem(front);
    if (problem) return setError(problem);
    setError("");
    frontSent.current = front;
    if (timer.current) clearTimeout(timer.current);
    flush();
    const send = sending.current.then(async () => {
      // As it is after that typing was sent.
      const now = new Date();
      const base = { ...note, ...queryClient.getQueryData<Note>(noteKey(note.id)), text: saved.current ?? note.text };
      const postedAt = postedWith({ ...base, front: before }, front, zone, now);
      if (!outbox.enabled || !user) return shownEverywhere(queryClient, await editNoteFront(note.id, front));
      const item = noteFrontItem({ account: user.id, note: base, front, postedAt, now, seq: nextSeq() });
      await outbox.enqueue(item);
      shownEverywhere(queryClient, (item.shows as EditShows).note!);
    });
    sending.current = send.catch(() => {});
    try {
      await send;
      // Pages and the Feed are in date order.
      if (!outbox.enabled || !user) void queryClient.invalidateQueries({ queryKey: feedKey });
    } catch (e) {
      if (frontSent.current === front) frontSent.current = null;
      setError(e instanceof Error && e.message ? e.message : "Couldn't save this page's properties");
    }
  };
  const changeDate = (wall: string) => {
    if (wall > wallNowIn(new Date(), zone)) return setError("A page's date can't be in the future.");
    void editFront((f) => frontWithDate(f, wall));
  };
  // The tags on the pages and notes this device has seen, to suggest.
  const knownTags = useMemo(() => {
    if (!properties.open) return [];
    const seen = queryClient.getQueriesData<FeedData>({ queryKey: feedKey }).flatMap(([, d]) => (isFeedData(d) ? d.pages : []));
    return [...new Set(seen.flatMap((p) => p.notes.flatMap(pageTags)))].sort((a, b) => a.localeCompare(b));
  }, [properties.open, queryClient]);

  // attachFiles uploads files pasted, dropped or picked into the page, in
  // order, each to a line of its own at `at` (coregateway#166). Only the
  // attachments are taken from coreban's answer: its text may be behind a
  // save still on its way.
  const attachFiles = async (files: File[], at: number) => {
    const ed = editor.current;
    const current = latest.current.note;
    if (!ed || !current || files.length === 0) return;
    if (!isAdmin) {
      setError("Only an admin's page takes attachments.");
      return;
    }
    setError("");
    const marks = files.map((f) => ed.startUpload(at, f.name || "file"));
    for (const [i, f] of files.entries()) {
      try {
        const done = await attachToPage(current.id, f, pageTitle(latest.current.draft ?? current.text));
        queryClient.setQueryData<Note>(noteKey(current.id), (old) =>
          old ? { ...old, attachments: done.note.attachments } : old,
        );
        void queryClient.invalidateQueries({ queryKey: feedKey });
        ed.finishUpload(marks[i], embedText(done.kind, done.name));
      } catch (e) {
        ed.finishUpload(marks[i], null);
        setError(e instanceof Error && e.message ? e.message : `Couldn't attach ${f.name}`);
      }
    }
  };

  // Turning it into a note goes back to the Feed, where the note is whole
  // again; a note opened here by its link can be made a page in place.
  const setPage = useMutation({
    mutationFn: async ({ note, page }: { note: Note; page: boolean }): Promise<Note> => {
      if (!outbox.enabled || !user) return setNotePage(note.id, page);
      const item = notePageItem({ account: user.id, note, page, now: new Date(), seq: nextSeq() });
      await outbox.enqueue(item);
      return (item.shows as EditShows).note!;
    },
    onSuccess: (done) => {
      shownEverywhere(queryClient, done);
      if (!done.page_made_at) back();
    },
    onError: (e: Error) => setError(e.message || "Couldn't change this page"),
  });

  // Archived or deleted, there is nothing to stay for (#290).
  const removal = usePageRemoval(() => {
    gone.current = true;
    back();
  });

  // A note showing a linked record has no text of its own to be a page.
  if (!note || note.link) {
    return (
      <div className="mx-auto w-full max-w-[96rem] px-4 py-8 md:px-8 lg:px-16">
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
  // A coreban from before pages had properties sends none: no icon then.
  const hasProperties = note.front !== undefined && !!note.page_made_at;
  const date = pageDate(note, zone);
  const tags = pageTags(note);
  const tooLong = longerThan(text, MAX_PAGE_LENGTH);
  // A page longer than a note can't be a note again until it is shorter, so
  // its menu doesn't offer it.
  const tooLongForNote = !!note.page_made_at && longerThan(text.trim(), noteLimit(isAdmin));
  const waiting = queuedEdits.some((i) => (i.shows as EditShows | undefined)?.note?.id === note.id);
  const status = tooLong
    ? `Too long: ${[...text].length.toLocaleString()} / ${MAX_PAGE_LENGTH.toLocaleString()} characters`
    : save.isPending || (draft !== null && draft !== saved.current)
      ? "Saving…"
      : waiting
        ? "Waiting to send"
        : "Saved";

  return (
    <div className="mx-auto w-full max-w-[96rem] px-4 pt-6 md:px-8 md:pt-8 lg:px-16">
      <div className="flex items-center justify-between gap-2">
        <BackButton onClick={back} label={backLabel} />
        {/* Behind a menu, so a page isn't removed by a stray tap. */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className="h-11 w-11 text-muted-foreground" aria-label="Page actions">
              <MoreHorizontal className="h-5 w-5" aria-hidden />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-48">
            {/* Every page is a note in the Feed: this goes to it there, on
                its day, and flashes it. */}
            <DropdownMenuItem
              className="min-h-11 gap-2"
              onSelect={() => {
                flush();
                navigate("/dashboard/feed", { state: { jumpTo: note } });
              }}
            >
              <MessageSquareText className="h-4 w-4" aria-hidden />
              Jump to Feed
            </DropdownMenuItem>
            {!archived && isAdmin && (
              <DropdownMenuItem className="min-h-11 gap-2" onSelect={() => filePicker.current?.click()}>
                <Paperclip className="h-4 w-4" aria-hidden />
                Attach a file
              </DropdownMenuItem>
            )}
            {!archived && !tooLongForNote && (
              <DropdownMenuItem
                className="min-h-11 gap-2"
                disabled={setPage.isPending || (!note.page_made_at && !text.trim())}
                onSelect={() => {
                  setError("");
                  flush();
                  // Leaving the page asks first; making one doesn't.
                  if (note.page_made_at) setConfirmRemove(true);
                  else setPage.mutate({ note, page: true });
                }}
              >
                {note.page_made_at ? <FileMinus className="h-4 w-4" aria-hidden /> : <FilePlus2 className="h-4 w-4" aria-hidden />}
                {note.page_made_at ? "Turn into a note" : "Make a page"}
              </DropdownMenuItem>
            )}
            {!archived && (
              <DropdownMenuItem
                className="min-h-11 gap-2"
                onSelect={() => {
                  flush();
                  removal.archive({ ...note, text });
                }}
              >
                <Archive className="h-4 w-4" aria-hidden />
                Archive
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem
              className="min-h-11 gap-2 text-destructive focus:text-destructive"
              onSelect={() => removal.askDelete({ ...note, text })}
            >
              <Trash2 className="h-4 w-4" aria-hidden />
              Delete page
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* The title has its own box (coregateway#260); the page's heading
          names it for a screen reader. */}
      <h1 className="sr-only">{pageTitle(text)}</h1>
      <textarea
        ref={titleBox}
        rows={1}
        value={typedTitle ?? title}
        readOnly={archived}
        placeholder={NEW_PAGE_TEXT}
        aria-label="Page title"
        enterKeyHint="next"
        onFocus={() => setTypedTitle(title)}
        onBlur={() => {
          setTypedTitle(null);
          flush();
        }}
        onChange={(e) => {
          // Pasted lines: the first is the title, the rest goes on top of
          // the content.
          const [first, ...rest] = e.target.value.split(/\r?\n/);
          setTypedTitle(first);
          change((t) => {
            const under = splitPage(t).body;
            const titled = withTitle(t, first);
            return rest.length ? withBody(titled, [...rest, ...(under ? [under] : [])].join("\n")) : titled;
          });
        }}
        onKeyDown={(e) => {
          if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
          e.preventDefault();
          editor.current?.focusStart();
        }}
        className="mt-4 block w-full resize-none overflow-hidden bg-transparent text-2xl font-semibold tracking-tight outline-none placeholder:text-muted-foreground/60 focus-visible:ring-0 md:text-3xl"
      />
      <PropertiesLine
        when={whenOf({ date })}
        status={archived ? undefined : status}
        statusClassName={cn(tooLong && "text-destructive")}
        tags={tags}
        open={properties.open}
        onToggle={hasProperties && !archived ? properties.toggle : undefined}
      />
      {hasProperties && !archived && properties.drawn && (
        <PropertiesBox
          hidden={!properties.open}
          date={date}
          tags={tags}
          inner={frontAsText(note, zone)}
          knownTags={knownTags}
          onDate={changeDate}
          onTags={(next) => void editFront((f) => frontWithTags(f, next))}
          onInner={(inner) => void editFront(() => frontFromText(inner))}
        />
      )}

      {archived && (
        <p className="mt-4 flex items-center gap-2 rounded-lg border border-dashed border-border px-3 py-2 text-sm text-muted-foreground">
          <Archive className="h-4 w-4 shrink-0" aria-hidden />
          This note is archived. Restore it from the Feed's Archived view to edit it.
        </p>
      )}
      <ConflictNotice noteId={note.id} />
      {error && (
        <p role="alert" className="mt-4 text-sm text-destructive">
          {error}
        </p>
      )}
      <input
        ref={filePicker}
        type="file"
        multiple
        accept={ATTACH_ACCEPT}
        className="hidden"
        aria-label="Attach a file"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          void attachFiles(files, editor.current?.fileSpot() ?? body.length);
        }}
      />
      {loose.length ? (
        <div className="mt-6">
          <AttachmentGrid attachments={loose} onOpen={setViewing} />
          <AttachmentViewer
            attachments={loose}
            index={viewing}
            onIndex={setViewing}
            onClose={() => setViewing(null)}
          />
        </div>
      ) : null}

      <AlertDialog open={confirmRemove} onOpenChange={setConfirmRemove}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Turn this page into a note?</AlertDialogTitle>
            <AlertDialogDescription>
              It goes back to being a plain note in the Feed, with all its text. You can make it a page again from
              its menu.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="min-h-11">Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="min-h-11"
              onClick={() => setPage.mutate({ note, page: false })}
            >
              Turn into a note
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {removal.dialog}

      <MarkdownEditor
        ref={editor}
        variant="page"
        value={body}
        onChange={(next) => change((t) => withBody(t, next))}
        onBlur={() => flush()}
        readOnly={archived}
        onFiles={archived ? undefined : (files, at) => void attachFiles(files, at)}
        onAttach={!archived && isAdmin ? () => filePicker.current?.click() : undefined}
        placeholder={archived ? undefined : isAdmin ? "Write here, or type / to attach a file" : "Write here"}
        embeds={embeds}
        vimKeys={vimSettings.on}
        vimrc={vimSettings.vimrc}
        label="Page text"
        className="mt-4 text-base leading-7"
      />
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
