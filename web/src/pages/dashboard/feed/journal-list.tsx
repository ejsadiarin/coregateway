import { useDeferredValue, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { format, isSameYear } from "date-fns";
import { BookOpen, NotebookPen, Search } from "lucide-react";
import { fetchJournalEntries, journalKeys, whenOf, withQueuedEntries, type JournalEntry } from "@/lib/journal";
import { journalLink, useNewJournalEntry } from "@/hooks/use-journal";
import { useOutbox } from "@/contexts/outbox-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

// The journal in Pages (coregateway#177): every entry in the journal's
// folder, newest first, grouped by month. Search finds words in the text
// on coreban, and in titles, tags and previews on the device, so it works
// offline too.

// How many entries show before "Show older entries".
const SHOWN_AT_FIRST = 60;

const matches = (e: JournalEntry, words: string[]) => {
  const hay = `${e.name}\n${e.preview}\n${e.tags.join(" ")}`.toLowerCase();
  return words.every((w) => hay.includes(w));
};

export function JournalList() {
  const outbox = useOutbox();
  const [q, setQ] = useState("");
  const [limit, setLimit] = useState(SHOWN_AT_FIRST);
  const [asking, setAsking] = useState(false);
  const [title, setTitle] = useState("");
  const query = useQuery({
    queryKey: journalKeys.entries(),
    queryFn: () => fetchJournalEntries(),
    refetchOnMount: "always",
  });
  const all = useMemo(() => withQueuedEntries(query.data ?? [], outbox.items), [query.data, outbox.items]);
  const wanted = useDeferredValue(q.trim());
  const search = useQuery({
    queryKey: journalKeys.entries(wanted),
    queryFn: () => fetchJournalEntries(wanted),
    enabled: wanted.length > 0,
    staleTime: 30_000,
    retry: false,
  });
  const shown = useMemo(() => {
    if (!wanted) return all;
    const words = wanted.toLowerCase().split(/\s+/);
    const inText = new Set((search.data ?? []).map((e) => e.name));
    return all.filter((e) => inText.has(e.name) || matches(e, words));
  }, [all, wanted, search.data]);
  const newEntry = useNewJournalEntry(all);
  const now = new Date();

  // Months, in order, each with its entries.
  const months = useMemo(() => {
    const out: { label: string; entries: JournalEntry[] }[] = [];
    for (const e of shown.slice(0, limit)) {
      const when = whenOf(e);
      const label = when ? format(when, "MMMM yyyy") : "Undated";
      if (out.at(-1)?.label !== label) out.push({ label, entries: [] });
      out[out.length - 1].entries.push(e);
    }
    return out;
  }, [shown, limit]);

  const start = () => {
    newEntry.reset();
    setTitle("");
    setAsking(true);
  };

  return (
    <>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {all.length > 0 && (
          <label className="relative min-w-0 flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              type="search"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setLimit(SHOWN_AT_FIRST);
              }}
              placeholder="Find an entry"
              aria-label="Find an entry"
              className="min-h-11 pl-9"
            />
          </label>
        )}
        <Button className="min-h-11" onClick={start}>
          <NotebookPen className="h-4 w-4" aria-hidden />
          New entry
        </Button>
      </div>

      {query.isPending && all.length === 0 ? (
        <div role="status" aria-label="Loading the journal" className="mt-8 grid gap-3">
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
          <BookOpen className="h-6 w-6 text-muted-foreground" aria-hidden />
          <p className="max-w-sm text-sm text-muted-foreground">No entries in the journal yet. Start one with New entry.</p>
        </div>
      ) : (
        <>
          {months.map((m) => (
            <section key={m.label} aria-label={m.label} className="mt-6">
              <h2 className="mb-2 font-mono text-[11px] uppercase tracking-[0.18em] text-muted-foreground">{m.label}</h2>
              <ul className="grid gap-2">
                {m.entries.map((e) => {
                  const when = whenOf(e);
                  const timed = when && !e.date.endsWith("T00:00");
                  return (
                    <li key={e.name}>
                      <Link
                        to={journalLink(e.name)}
                        state={{ back: "Journal" }}
                        className="grid gap-1 rounded-lg border border-border bg-card px-4 py-3 transition-colors hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <span className="flex items-start justify-between gap-3">
                          <span className="min-w-0 break-words font-medium">{e.title}</span>
                          {when && (
                            <time
                              dateTime={e.date}
                              className="shrink-0 font-mono text-[10px] uppercase tabular-nums tracking-[0.18em] text-muted-foreground"
                            >
                              {format(when, isSameYear(when, now) ? "MMM d" : "MMM d, yyyy")}
                              {timed && ` · ${format(when, "h:mm a")}`}
                            </time>
                          )}
                        </span>
                        {e.preview && (
                          <span className="line-clamp-2 whitespace-pre-line break-words text-sm text-muted-foreground">
                            {e.preview}
                          </span>
                        )}
                        {e.tags.length > 0 && (
                          <span className="flex flex-wrap gap-1">
                            {e.tags.map((t) => (
                              <span key={t} className="rounded bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">
                                #{t}
                              </span>
                            ))}
                          </span>
                        )}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
          {shown.length === 0 && <p className="mt-6 text-sm text-muted-foreground">No entry matches “{wanted}”.</p>}
          {shown.length > limit && (
            <Button variant="outline" className="mt-4 min-h-11 w-full" onClick={() => setLimit((n) => n + 100)}>
              Show older entries
            </Button>
          )}
        </>
      )}

      <Dialog open={asking} onOpenChange={setAsking}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>New journal entry</DialogTitle>
            <DialogDescription>
              Saved in your journal folder as today's date and this title, with the date and tags at its top.
            </DialogDescription>
          </DialogHeader>
          <form
            className="grid gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              newEntry.mutate(title, { onSuccess: () => setAsking(false) });
            }}
          >
            <Input
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Title"
              aria-label="Title"
              className="min-h-11"
            />
            {newEntry.isError && (
              <p role="alert" className="text-sm text-destructive">
                {newEntry.error.message}
              </p>
            )}
            <Button type="submit" className="min-h-11" disabled={newEntry.isPending || !title.trim()}>
              Start writing
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
