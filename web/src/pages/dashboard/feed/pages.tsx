import { Fragment, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useInfiniteQuery } from '@tanstack/react-query';
import { format, isSameYear } from 'date-fns';
import { Archive, FilePlus2, FileText, Link2, MoreHorizontal, Search, Trash2 } from 'lucide-react';
import { fetchPages, pagesKey } from '@/lib/feed';
import { pageSummary, shownPages } from '@/lib/note-page';
import { pageTags } from '@/lib/page-front';
import { useNewPage } from '@/hooks/use-new-page';
import { useJournalStatus } from '@/hooks/use-journal';
import { useAuth } from '@/contexts/auth-context';
import { JournalList } from './journal-list';
import { SaveLinkDialog } from './save-link-dialog';
import { PageCover } from './page-card';
import { usePageRemoval } from './page-removal';
import { usePageTitle } from '@/components/layout/page-title';
import { Button } from '@/components/ui/button';
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuTrigger } from '@/components/ui/context-menu';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { SwipeLeft } from '@/components/ui/swipe-left';
import type { Note } from '@/types/feed';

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

// PageRow is one page of the list: a tap opens it. To put it away
// (coregateway#290), a finger swipes it left or holds it for its menu; a
// mouse has the same menu on a button that shows on hover, and on right-click.
function PageRow({ note, onArchive, onDelete }: { note: Note; onArchive: () => void; onDelete: () => void }) {
  const navigate = useNavigate();
  const { title, source, preview, cover } = useMemo(() => pageSummary(note), [note]);
  const tags = useMemo(() => pageTags(note), [note]);
  const posted = new Date(note.posted_at);
  const to = `/dashboard/feed/pages/${note.id}`;
  const actions = [
    { label: 'Open', icon: FileText, run: () => navigate(to, { state: { back: 'Pages' } }) },
    { label: 'Archive', icon: Archive, run: onArchive },
    { label: 'Delete page', icon: Trash2, run: onDelete, destructive: true }
  ];
  const item = (destructive?: boolean) => 'min-h-11 gap-2 ' + (destructive ? 'text-destructive focus:text-destructive' : '');
  return (
    <li>
      <SwipeLeft
        onSwipe={onDelete}
        icon={<Trash2 className="h-4 w-4" />}
        iconClassName="bg-destructive text-destructive-foreground"
      >
        <ContextMenu>
          <ContextMenuTrigger asChild>
            <div className="group relative">
              <Link
                to={to}
                state={{ back: 'Pages' }}
                draggable={false}
                className="flex select-none items-start gap-3 rounded-lg border border-border bg-card p-3 transition-colors hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [@media(hover:hover)]:pr-14"
              >
                {cover && <PageCover cover={cover} small className="h-16 w-16 shrink-0 rounded-md" />}
                <span className="grid min-w-0 flex-1 gap-1">
                  <span className="flex items-start justify-between gap-3">
                    <span className="line-clamp-2 min-w-0 break-words font-medium">{title}</span>
                    <time
                      dateTime={note.posted_at}
                      className="shrink-0 pt-1 font-mono text-[10px] uppercase tabular-nums tracking-[0.18em] text-muted-foreground"
                    >
                      {format(posted, isSameYear(posted, new Date()) ? 'MMM d' : 'MMM d, yyyy')}
                    </time>
                  </span>
                  {source && <span className="truncate text-xs text-muted-foreground">{source}</span>}
                  {preview && (
                    <span className="line-clamp-2 whitespace-pre-line break-words text-sm text-muted-foreground">
                      {preview}
                    </span>
                  )}
                  {tags.length > 0 && (
                    <span className="flex flex-wrap gap-1">
                      {tags.map((t) => (
                        <span key={t} className="rounded bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">
                          #{t}
                        </span>
                      ))}
                    </span>
                  )}
                </span>
              </Link>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Actions for ${title}`}
                    className="absolute right-1.5 top-1.5 hidden h-11 w-11 text-muted-foreground opacity-0 transition-opacity focus-visible:opacity-100 group-hover:opacity-100 data-[state=open]:opacity-100 [@media(hover:hover)]:inline-flex"
                  >
                    <MoreHorizontal className="h-4 w-4" aria-hidden />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="min-w-48">
                  {actions.map((a) => (
                    <Fragment key={a.label}>
                      {a.destructive && <DropdownMenuSeparator />}
                      <DropdownMenuItem className={item(a.destructive)} onSelect={a.run}>
                        <a.icon className="h-4 w-4" aria-hidden />
                        {a.label}
                      </DropdownMenuItem>
                    </Fragment>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </ContextMenuTrigger>
          <ContextMenuContent>
            {actions.map((a) => (
              <Fragment key={a.label}>
                {a.destructive && <ContextMenuSeparator />}
                <ContextMenuItem className={item(a.destructive)} onSelect={a.run}>
                  <a.icon className="h-4 w-4" aria-hidden />
                  {a.label}
                </ContextMenuItem>
              </Fragment>
            ))}
          </ContextMenuContent>
        </ContextMenu>
      </SwipeLeft>
    </li>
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
  const shown = words.length ? all.filter((n) => {
    // Its text and its tags, so #travel finds the pages tagged so.
    const text = [n.text, ...pageTags(n).map((t) => `#${t}`)].join('\n').toLowerCase();
    return words.every((w) => text.includes(w));
  }) : all;
  const newPage = useNewPage();
  const removal = usePageRemoval();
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
      {removal.dialog}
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
            {shown.map((n) => (
              <PageRow key={n.id} note={n} onArchive={() => removal.archive(n)} onDelete={() => removal.askDelete(n)} />
            ))}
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
