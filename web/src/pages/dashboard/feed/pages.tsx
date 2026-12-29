import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useInfiniteQuery } from '@tanstack/react-query';
import { format, isSameYear } from 'date-fns';
import { FilePlus2, FileText, Link2, Search } from 'lucide-react';
import { fetchPages, pagesKey } from '@/lib/feed';
import { pagePreview, pageTitle, shownPages } from '@/lib/note-page';
import { useNewPage } from '@/hooks/use-new-page';
import { useJournalStatus } from '@/hooks/use-journal';
import { useAuth } from '@/contexts/auth-context';
import { JournalList } from './journal-list';
import { SaveLinkDialog } from './save-link-dialog';
import { usePageTitle } from '@/components/layout/page-title';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

// Pages (#135): every note made a page, newest first, each a way to it.
// The list is a Feed view like Pinned, so a note changed in the Feed or on
// its page changes here too. New page (#143) starts one from here, and Save a
// link (#287) makes one of a post or article. An
// admin who holds the journal (#177) switches here between pages and
// journal entries.

// ViewSwitch picks between pages and the journal.
function ViewSwitch({ view, onView }: { view: 'pages' | 'journal'; onView: (v: 'pages' | 'journal') => void }) {
  return (
    <div role="tablist" aria-label="Show" className="mb-4 inline-flex rounded-lg border border-border p-1">
      {(['pages', 'journal'] as const).map((v) => (
        <button
          key={v}
          type="button"
          role="tab"
          aria-selected={view === v}
          onClick={() => onView(v)}
          className={
            'min-h-9 rounded-md px-4 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ' +
            (view === v ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground')
          }
        >
          {v === 'pages' ? 'Pages' : 'Journal'}
        </button>
      ))}
    </div>
  );
}

export default function PagesPage() {
  const journal = useJournalStatus();
  const [params, setParams] = useSearchParams();
  const hasJournal = !!journal.data?.on;
  const view = hasJournal && params.get('view') === 'journal' ? 'journal' : 'pages';
  const onView = (v: 'pages' | 'journal') => setParams(v === 'journal' ? { view: 'journal' } : {}, { replace: true });
  usePageTitle(view === 'journal' ? 'Journal' : 'Pages');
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
  // Saving a link (coregateway#287); ?save opens it, as the palette does.
  const { isGuest } = useAuth();
  const saving = !isGuest && params.has('save');
  const saveLinkButton = !isGuest && (
    <Button
      variant="outline"
      className="min-h-11"
      onClick={() => setParams({ save: '' }, { replace: true })}
      aria-label="Save a link"
    >
      <Link2 className="h-4 w-4" aria-hidden />
      <span className={all.length > 0 ? 'max-sm:hidden' : undefined}>Save a link</span>
    </Button>
  );
  const newPageButton = (
    <Button className="min-h-11" onClick={() => newPage.mutate()} disabled={newPage.isPending}>
      <FilePlus2 className="h-4 w-4" aria-hidden />
      New page
    </Button>
  );

  if (view === 'journal') {
    return (
      <div className="mx-auto w-full max-w-3xl px-4 pb-24 pt-6 md:px-8 md:pt-8">
        <div>
          <ViewSwitch view={view} onView={onView} />
        </div>
        <h1 className="text-3xl font-semibold tracking-tight">Journal</h1>
        <JournalList />
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-24 pt-6 md:px-8 md:pt-8">
      {hasJournal && (
        <div>
          <ViewSwitch view={view} onView={onView} />
        </div>
      )}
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
          {saveLinkButton}
          {newPageButton}
        </div>
      </div>
      <SaveLinkDialog open={saving} onClose={() => setParams({}, { replace: true })} />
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
            No pages yet. Start one with New page, save a post or article from its link, or choose Make a page from a note's menu in the Feed.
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
