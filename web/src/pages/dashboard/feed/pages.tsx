import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { format, isSameYear } from 'date-fns';
import { FilePlus2, FileText, Search } from 'lucide-react';
import { fetchPages, noteKey, pagesKey, postNote, setNotePage } from '@/lib/feed';
import { NEW_PAGE_TEXT, pagePreview, pageTitle, shownPages } from '@/lib/note-page';
import { notePageItem, type EditShows } from '@/lib/outbox-edits';
import { nextSeq, noteItem, queuedNote } from '@/lib/outbox-notes';
import { newId } from '@/lib/new-id';
import { useAuth } from '@/contexts/auth-context';
import { useOutbox } from '@/contexts/outbox-context';
import type { Note } from '@/types/feed';
import { usePageTitle } from '@/components/layout/page-title';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

// Pages (#135): every note made a page, newest first, each a way to it.
// The list is a Feed view like Pinned, so a note changed in the Feed or on
// its page changes here too. New page (#143) starts one from here.

// useNewPage makes a page and opens it to write in. It is a note in the
// Feed, posted through the Outbox queue like any other, so it works
// offline; the page opens from the copy kept for it until coreban has it.
function useNewPage() {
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

export default function PagesPage() {
  usePageTitle('Pages');
  const [q, setQ] = useState('');
  const query = useInfiniteQuery({
    queryKey: pagesKey,
    queryFn: ({ pageParam }) => fetchPages(pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.older ?? undefined,
    refetchOnMount: 'always'
  });
  const all = useMemo(() => shownPages(query.data?.pages ?? []), [query.data]);
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const shown = words.length ? all.filter((n) => words.every((w) => n.text.toLowerCase().includes(w))) : all;
  const now = new Date();
  const newPage = useNewPage();
  const newPageButton = (
    <Button className="min-h-11" onClick={() => newPage.mutate()} disabled={newPage.isPending}>
      <FilePlus2 className="h-4 w-4" aria-hidden />
      New page
    </Button>
  );

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-24 pt-6 md:px-8 md:pt-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-3xl font-semibold tracking-tight">
          Pages
          {all.length > 0 && <span className="ml-2 text-base font-normal text-muted-foreground">· {all.length}</span>}
        </h1>
        <div className="flex w-full items-center gap-2 sm:w-auto">
          {all.length > 0 && (
            <label className="relative min-w-0 flex-1 sm:w-64 sm:flex-none">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden
              />
              <Input
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Find a page"
                aria-label="Find a page"
                className="min-h-11 pl-9"
              />
            </label>
          )}
          {newPageButton}
        </div>
      </div>
      {newPage.isError && (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {newPage.error.message || "Couldn't make a page"}
        </p>
      )}

      {query.isPending ? (
        <div role="status" aria-label="Loading pages" className="mt-8 grid gap-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-20 animate-pulse rounded-lg bg-muted/40" />
          ))}
        </div>
      ) : query.isError && all.length === 0 ? (
        <p role="alert" className="mt-8 text-sm text-destructive">
          {query.error.message}
        </p>
      ) : all.length === 0 ? (
        <div className="mt-12 grid justify-items-center gap-3 text-center">
          <FileText className="h-6 w-6 text-muted-foreground" aria-hidden />
          <p className="max-w-sm text-sm text-muted-foreground">
            No pages yet. Start one with New page, or choose Make a page from a note's menu in the Feed.
          </p>
          <Button asChild variant="outline" className="min-h-11">
            <Link to="/dashboard/feed">Go to the Feed</Link>
          </Button>
        </div>
      ) : (
        <>
          <ul aria-label="Pages" className="mt-6 grid gap-2">
            {shown.map((n) => {
              const posted = new Date(n.posted_at);
              const preview = pagePreview(n.text);
              return (
                <li key={n.id}>
                  <Link
                    to={`/dashboard/feed/pages/${n.id}`}
                    state={{ back: 'Pages' }}
                    className="grid gap-1 rounded-lg border border-border bg-card px-4 py-3 transition-colors hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span className="flex items-start justify-between gap-3">
                      <span className="flex min-w-0 items-start gap-2 font-medium">
                        <FileText className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                        <span className="min-w-0 break-words">{pageTitle(n.text)}</span>
                      </span>
                      <time
                        dateTime={n.posted_at}
                        className="shrink-0 font-mono text-[10px] uppercase tabular-nums tracking-[0.18em] text-muted-foreground"
                      >
                        {format(posted, isSameYear(posted, now) ? 'MMM d' : 'MMM d, yyyy')}
                      </time>
                    </span>
                    {preview && (
                      <span className="line-clamp-2 whitespace-pre-line break-words pl-6 text-sm text-muted-foreground">
                        {preview}
                      </span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
          {shown.length === 0 && <p className="mt-6 text-sm text-muted-foreground">No page matches “{q.trim()}”.</p>}
          {query.hasNextPage && (
            <Button
              variant="outline"
              className="mt-4 min-h-11 w-full"
              onClick={() => query.fetchNextPage()}
              disabled={query.isFetchingNextPage}
            >
              {query.isFetchingNextPage ? 'Loading…' : 'Show older pages'}
            </Button>
          )}
        </>
      )}
    </div>
  );
}
