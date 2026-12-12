import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { ArrowLeft, MoreHorizontal, Paperclip, Trash2 } from "lucide-react";
import {
  assetUrl,
  deleteJournalEntry,
  fetchJournalEntry,
  frontOf,
  journalDeleteItem,
  journalKeys,
  journalRenameItem,
  journalWriteItem,
  mediaKind,
  NAME_RULE,
  queuedJournal,
  renamed,
  renameJournalEntry,
  splitFront,
  titleOf,
  uploadJournalAsset,
  validName,
  whenOf,
  writeJournalEntry,
  type JournalFull,
  type JournalShows,
} from "@/lib/journal";
import type { Embed } from "@/lib/markdown-embeds";
import { linkedFiles } from "@/lib/page-attachments";
import { nextSeq } from "@/lib/outbox-notes";
import { useVimSettings } from "@/lib/vim-mode";
import { MarkdownEditor, type MarkdownEditorHandle } from "@/components/markdown/markdown-editor";
import { journalLink } from "@/hooks/use-journal";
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

// A journal entry (coregateway#177), read and edited in place like a page.
// The editor holds the text below the front matter, which is kept as it
// is; the title is the file's name after its day, and changing it renames
// the file. Edits go through the Outbox queue, from the text this device
// last saved, so coreban merges them with any made in Obsidian meanwhile.

const SAVE_AFTER_MS = 900;

export default function JournalEntryPage() {
  const { name = "" } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const cameFrom = (location.state as { back?: string } | null)?.back === "Journal";
  const fresh = !!(location.state as { fresh?: boolean } | null)?.fresh;
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const outbox = useOutbox();
  const vimSettings = useVimSettings();
  const editor = useRef<MarkdownEditorHandle>(null);
  const filePicker = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);

  const queued = useMemo(() => queuedJournal(outbox.items), [outbox.items]);
  // An entry made or renamed here and still in the queue isn't on coreban
  // under this name yet: it shows from what the queue holds.
  const from = queued.renamedFrom.get(name);
  const onlyHere = queued.made.has(name) || !!from;
  const query = useQuery({
    queryKey: journalKeys.entry(name),
    queryFn: () => fetchJournalEntry(name),
    enabled: !onlyHere,
    initialData: () => queryClient.getQueryData<JournalFull>(journalKeys.entry(from ?? name)),
    initialDataUpdatedAt: 0,
    retry: (count, e) => count < 2 && !/isn't in the journal/i.test(e.message),
  });
  const current = queued.texts.get(name)?.text ?? query.data?.text;
  const conflict = useQuery({
    queryKey: journalKeys.conflict(name),
    queryFn: () => null as string | null,
    enabled: false,
  }).data;

  // Renamed in Obsidian while an edit of it waited: once nothing more
  // waits under this name, the screen follows the entry to its new name.
  const moved = useQuery({
    queryKey: journalKeys.moved(name),
    queryFn: () => null as string | null,
    enabled: false,
  }).data;
  const stillQueued = outbox.items.some((i) => i.kind === "journal-write" && (i.shows as JournalShows).name === name);
  useEffect(() => {
    if (!moved || stillQueued) return;
    queryClient.setQueryData(journalKeys.moved(name), null);
    navigate(journalLink(moved), { replace: true, state: location.state });
  }, [moved, stillQueued, name, navigate, queryClient, location.state]);

  // draft is the whole file as on screen; saved what was last sent. A
  // change from elsewhere comes in only while nothing here is unsaved.
  const [draft, setDraft] = useState<string | null>(null);
  const saved = useRef<string | null>(null);
  useEffect(() => {
    if (current === undefined) return;
    if ((draft === null || draft === saved.current) && current !== saved.current) {
      saved.current = current;
      setDraft(current);
    }
  }, [current, draft]);
  const text = draft ?? current ?? "";
  const { head, body } = splitFront(text);
  const { date, tags } = frontOf(text);
  usePageTitle(titleOf(name));

  const [title, setTitle] = useState(titleOf(name));
  useEffect(() => setTitle(titleOf(name)), [name]);
  useEffect(() => {
    if (fresh && current !== undefined) editor.current?.focus();
  }, [fresh, current !== undefined]); // eslint-disable-line react-hooks/exhaustive-deps

  // send queues the text, from what was last saved.
  const send = async (text: string, base: string) => {
    if (!outbox.enabled || !user) {
      const done = await writeJournalEntry(name, text, base);
      queryClient.setQueryData(journalKeys.entry(name), done.entry);
      if (done.conflict_copy) queryClient.setQueryData(journalKeys.conflict(name), done.conflict_copy);
      return;
    }
    await outbox.enqueue(journalWriteItem({ account: user.id, name, text, base, queue: outbox.items, now: new Date(), seq: nextSeq() }));
  };
  const latest = useRef({ draft, send });
  latest.current = { draft, send };
  const flush = useRef(() => {
    const { draft, send } = latest.current;
    const base = saved.current;
    if (draft === null || base === null || draft === base) return;
    saved.current = draft;
    setError("");
    send(draft, base).catch((e: Error) => {
      if (saved.current === draft) saved.current = base;
      setError(e.message || "Couldn't save this entry");
    });
  }).current;

  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const change = (nextBody: string) => {
    setDraft(head + nextBody);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, SAVE_AFTER_MS);
  };
  useEffect(() => {
    const away = () => document.visibilityState === "hidden" && flush();
    document.addEventListener("visibilitychange", away);
    return () => {
      document.removeEventListener("visibilitychange", away);
      if (timer.current) clearTimeout(timer.current);
      flush();
    };
  }, [flush]);

  // rename changes the file's name: its day stays, the title is new.
  const rename = async () => {
    const t = title.trim();
    if (t === titleOf(name)) return;
    const to = renamed(name, t);
    if (!t || !validName(t) || !validName(to)) {
      setError(t ? NAME_RULE : "An entry needs a title.");
      return;
    }
    setError("");
    if (timer.current) clearTimeout(timer.current);
    flush();
    try {
      if (!outbox.enabled || !user) {
        const done = await renameJournalEntry(name, to);
        queryClient.setQueryData(journalKeys.entry(to), done);
      } else {
        await outbox.enqueue(journalRenameItem({ account: user.id, from: name, to, queue: outbox.items, now: new Date(), seq: nextSeq() }));
      }
      navigate(journalLink(to), { replace: true, state: location.state });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't rename this entry");
    }
  };

  // remove deletes the entry: coreban moves its file to the journal
  // folder's .trash, where moving it back restores it. Unsaved typing is
  // dropped with it.
  const remove = async () => {
    if (timer.current) clearTimeout(timer.current);
    saved.current = latest.current.draft;
    try {
      if (!outbox.enabled || !user) await deleteJournalEntry(name);
      else await outbox.enqueue(journalDeleteItem({ account: user.id, name, queue: outbox.items, now: new Date(), seq: nextSeq() }));
      queryClient.removeQueries({ queryKey: journalKeys.entry(name), exact: true });
      if (cameFrom) navigate(-1);
      else navigate("/dashboard/feed/pages?view=journal", { replace: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't delete this entry");
    }
  };

  // The images and videos the text links show in the editor, from the
  // vault's assets folder, by the name the text gives them.
  const embeds = useMemo(() => {
    const out = new Map<string, Embed>();
    for (const file of linkedFiles(body)) {
      const kind = mediaKind(file);
      if (kind) out.set(file.toLowerCase(), { name: file, kind, url: assetUrl(file) });
    }
    return out;
  }, [body]);

  const attachFiles = async (files: File[], at: number) => {
    const ed = editor.current;
    if (!ed || files.length === 0) return;
    setError("");
    const marks = files.map((f) => ed.startUpload(at, f.name || "file"));
    for (const [i, f] of files.entries()) {
      try {
        const saved = await uploadJournalAsset(name, f);
        ed.finishUpload(marks[i], `![[${saved}]]`);
      } catch (e) {
        ed.finishUpload(marks[i], null);
        setError(e instanceof Error && e.message ? e.message : `Couldn't attach ${f.name}`);
      }
    }
  };

  const back = () => (cameFrom ? navigate(-1) : navigate("/dashboard/feed/pages?view=journal"));
  const backButton = (
    <Button variant="ghost" className="-ml-3 min-h-11 gap-2 text-muted-foreground" onClick={back} aria-label="Back to the journal">
      <ArrowLeft className="h-4 w-4" aria-hidden />
      Journal
    </Button>
  );

  if (current === undefined) {
    return (
      <div className="mx-auto w-full max-w-[96rem] px-4 pb-32 pt-6 md:px-8 md:pt-8 lg:px-16">
        {backButton}
        {query.isError ? (
          <p role="alert" className="mt-6 text-sm text-destructive">
            {query.error.message}
          </p>
        ) : (
          <div role="status" aria-label="Loading the entry" className="mt-6 h-40 animate-pulse rounded-lg bg-muted/40" />
        )}
      </div>
    );
  }

  const status = draft !== null && draft !== saved.current ? "Saving…" : stillQueued ? "Waiting to send" : "Saved";
  const when = whenOf({ date });

  return (
    <div className="mx-auto w-full max-w-[96rem] px-4 pb-32 pt-6 md:px-8 md:pt-8 lg:px-16">
      <div className="flex items-center justify-between gap-2">
        {backButton}
        {/* Behind a menu, so an entry isn't deleted by a stray tap. */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className="h-11 w-11 text-muted-foreground" aria-label="Entry actions">
              <MoreHorizontal className="h-5 w-5" aria-hidden />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-48">
            <DropdownMenuItem className="min-h-11 gap-2" onSelect={() => filePicker.current?.click()}>
              <Paperclip className="h-4 w-4" aria-hidden />
              Attach a file
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              className="min-h-11 gap-2 text-destructive focus:text-destructive"
              onSelect={() => setConfirmDelete(true)}
            >
              <Trash2 className="h-4 w-4" aria-hidden />
              Delete entry
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this entry?</AlertDialogTitle>
            <AlertDialogDescription>
              Its file moves to the .trash folder inside your journal folder, where moving it back restores it. Its
              images stay in the assets folder.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="min-h-11">Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="min-h-11 bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => void remove()}
            >
              Delete entry
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <form
        className="mt-4"
        onSubmit={(e) => {
          e.preventDefault();
          void rename();
        }}
      >
        <h1>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onBlur={() => void rename()}
            aria-label="Title"
            className="w-full bg-transparent text-3xl font-semibold tracking-tight outline-none focus-visible:ring-0"
          />
        </h1>
      </form>
      <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[10px] uppercase tabular-nums tracking-[0.18em] text-muted-foreground">
        {when && <time dateTime={date}>{format(when, date.endsWith("T00:00") ? "MMM d, yyyy" : "MMM d, yyyy · h:mm a")}</time>}
        {when && <span aria-hidden>·</span>}
        <span role="status">{status}</span>
        {tags.map((t) => (
          <span key={t} className="rounded bg-muted px-1.5 py-0.5 normal-case tracking-normal">
            #{t}
          </span>
        ))}
      </p>

      {conflict && (
        <div role="status" className="mt-4 rounded-lg border border-dashed border-amber-500/50 px-3 py-2 text-sm">
          <p>
            An edit made here and one made in Obsidian changed the same lines. This entry kept Obsidian's; yours is
            saved beside it as{" "}
            <Link to={journalLink(conflict)} className="underline underline-offset-2">
              {titleOf(conflict)}
            </Link>
            .
          </p>
          <button
            type="button"
            className="mt-1 text-muted-foreground underline underline-offset-2"
            onClick={() => queryClient.setQueryData(journalKeys.conflict(name), null)}
          >
            Dismiss
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className="mt-4 text-sm text-destructive">
          {error}
        </p>
      )}
      <input
        ref={filePicker}
        type="file"
        multiple
        accept="image/*,video/*,application/pdf"
        className="hidden"
        aria-label="Attach a file to the entry"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          void attachFiles(files, editor.current?.fileSpot() ?? body.length);
        }}
      />

      <MarkdownEditor
        ref={editor}
        variant="plain"
        value={body}
        onChange={change}
        onBlur={flush}
        onFiles={(files, at) => void attachFiles(files, at)}
        embeds={embeds}
        vimKeys={vimSettings.on}
        vimrc={vimSettings.vimrc}
        label="Entry text"
        className="mt-6 text-base leading-7"
        contentClassName="min-h-[60vh] [&_.cm-content]:min-h-[60vh] [&_.cm-content]:pb-24"
      />
    </div>
  );
}
