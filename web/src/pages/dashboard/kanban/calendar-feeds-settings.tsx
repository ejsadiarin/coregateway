import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, CalendarPlus, Copy, Eye, EyeOff, Pencil, RefreshCw, Trash2 } from "lucide-react";

import {
  calendarEventsKey,
  calendarFeedsKey,
  createCalendarFeed,
  deleteCalendarFeed,
  editCalendarFeed,
  fetchCalendarFeeds,
  revealCalendarAddress,
  syncCalendarFeed,
  type CalendarFeed,
  type CalendarFeedInput,
} from "@/lib/calendar-feeds";
import { kanbanErrorText } from "@/lib/kanban";
import { newId } from "@/lib/new-id";
import { cn } from "@/lib/utils";
import type { KanbanLabelColor } from "@/types/kanban";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
import { feedColor, swatchColor, swatches } from "./board-logic";

// syncedAgo says how long ago a feed was last fetched, roughly.
function syncedAgo(iso: string, now = Date.now()): string {
  const mins = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60000));
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 48) return `${hours} h ago`;
  return `${Math.round(hours / 24)} days ago`;
}

// CalendarFeedSettings is the Calendars section of the Settings page: the
// owner's calendar feeds (coreban#59), to add, rename, recolour, show or
// hide, sync and remove. Their events show on Kanban → Calendar.
export function CalendarFeedSettings() {
  const queryClient = useQueryClient();
  const feedsQuery = useQuery({ queryKey: calendarFeedsKey, queryFn: fetchCalendarFeeds });
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [removing, setRemoving] = useState<CalendarFeed | null>(null);

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: calendarFeedsKey });
  };
  const removeMutation = useMutation({
    mutationFn: (id: string) => deleteCalendarFeed(id),
    onSettled: () => {
      setRemoving(null);
      refresh();
    },
  });

  if (feedsQuery.isLoading) return <p className="text-sm text-muted-foreground">Loading calendars…</p>;
  if (feedsQuery.error) {
    return (
      <div>
        <p className="text-sm text-destructive">{kanbanErrorText(feedsQuery.error, "Couldn't load your calendars")}</p>
        <Button variant="outline" className="mt-2 min-h-11" onClick={() => void feedsQuery.refetch()}>
          Retry
        </Button>
      </div>
    );
  }
  const feeds = feedsQuery.data ?? [];

  return (
    <div className="flex flex-col gap-4">
      {feeds.length > 0 && (
        <ul className="divide-y divide-border border-y border-border" aria-label="Your calendars">
          {feeds.map((f) => (
            <li key={f.id} className="py-3">
              {editing === f.id ? (
                <FeedForm
                  feed={f}
                  onDone={() => {
                    setEditing(null);
                    refresh();
                  }}
                  onCancel={() => setEditing(null)}
                />
              ) : (
                <FeedRow
                  feed={f}
                  onEdit={() => setEditing(f.id)}
                  onRemove={() => setRemoving(f)}
                  onChanged={refresh}
                />
              )}
            </li>
          ))}
        </ul>
      )}

      {adding ? (
        <div className="rounded-xl border border-border p-4">
          <FeedForm
            onDone={() => {
              setAdding(false);
              refresh();
            }}
            onCancel={() => setAdding(false)}
          />
        </div>
      ) : (
        <div>
          <Button variant="outline" className="min-h-11" onClick={() => setAdding(true)}>
            <CalendarPlus className="mr-2 h-4 w-4" aria-hidden />
            Add a calendar
          </Button>
        </div>
      )}

      <details className="max-w-[65ch] text-sm text-muted-foreground">
        <summary className="min-h-11 cursor-pointer py-2.5 md:min-h-0 md:py-0">
          Where to find a Google calendar's address
        </summary>
        <ol className="mt-2 list-decimal space-y-1 pl-5">
          <li>On a computer, open Google Calendar signed in to the account that has the calendar.</li>
          <li>Settings (the gear) → under "Settings for my calendars", pick the calendar.</li>
          <li>
            Under "Integrate calendar", copy <span className="font-medium text-foreground">Secret address in iCal format</span>.
          </li>
          <li>Paste it here. Do the same for each calendar, in as many accounts as you like.</li>
        </ol>
        <p className="mt-2">
          Anyone with that address can read the calendar, so Core keeps it to itself and only ever shows its account.
          If it leaks, reset it in Google and paste the new one under Edit. A work or school account may not offer one.
        </p>
      </details>

      <AlertDialog open={removing !== null} onOpenChange={(open) => !open && setRemoving(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove this calendar?</AlertDialogTitle>
            <AlertDialogDescription>
              "{removing?.name}" and its events leave Core. The calendar itself stays as it is in Google; add it again
              any time.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="min-h-11">Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="min-h-11"
              disabled={removeMutation.isPending}
              onClick={(e) => {
                e.preventDefault();
                if (removing) removeMutation.mutate(removing.id);
              }}
            >
              Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function FeedRow({
  feed: f,
  onEdit,
  onRemove,
  onChanged,
}: {
  feed: CalendarFeed;
  onEdit: () => void;
  onRemove: () => void;
  onChanged: () => void;
}) {
  const queryClient = useQueryClient();
  const syncMutation = useMutation({
    mutationFn: () => syncCalendarFeed(f.id),
    onSettled: () => {
      onChanged();
      void queryClient.invalidateQueries({ queryKey: calendarEventsKey });
    },
  });
  const showMutation = useMutation({
    mutationFn: (shown: boolean) => editCalendarFeed(f.id, { shown }),
    onSettled: () => {
      onChanged();
      void queryClient.invalidateQueries({ queryKey: calendarEventsKey });
    },
  });
  const shown = showMutation.isPending ? !!showMutation.variables : f.shown;
  const labelId = `feed-${f.id}-name`;

  return (
    <div className="flex items-start gap-3">
      <span aria-hidden className="mt-1.5 h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: feedColor(f) }} />
      <div className="min-w-0 flex-1">
        <p id={labelId} className={cn("break-words text-sm font-medium", !shown && "text-muted-foreground")}>
          {f.name}
        </p>
        <p className="truncate text-xs text-muted-foreground">{f.address_hint}</p>
        <p className="mt-1 text-xs text-muted-foreground" aria-live="polite">
          {syncMutation.isPending ? (
            "Syncing…"
          ) : f.last_error ? (
            <span className="inline-flex items-start gap-1 text-destructive">
              <AlertCircle className="mt-0.5 h-3 w-3 shrink-0" aria-hidden />
              <span>
                Couldn't read it{f.last_synced_at ? ` (last read ${syncedAgo(f.last_synced_at)})` : ""}: {f.last_error}
              </span>
            </span>
          ) : f.last_synced_at ? (
            `Synced ${syncedAgo(f.last_synced_at)} · ${f.events} ${f.events === 1 ? "event" : "events"}`
          ) : (
            "Not synced yet"
          )}
        </p>
        {(syncMutation.error || showMutation.error) && (
          <p className="mt-1 text-xs text-destructive">
            {kanbanErrorText(syncMutation.error ?? showMutation.error, "Couldn't change the calendar")}
          </p>
        )}
      </div>
      <div className="flex shrink-0 items-center">
        <Button
          variant="ghost"
          size="icon"
          className="h-11 w-11 md:h-9 md:w-9"
          aria-label={`Sync ${f.name} now`}
          title="Sync now"
          disabled={syncMutation.isPending}
          onClick={() => syncMutation.mutate()}
        >
          <RefreshCw className={cn("h-4 w-4", syncMutation.isPending && "animate-spin")} />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="h-11 w-11 md:h-9 md:w-9"
          aria-label={`Edit ${f.name}`}
          title="Edit"
          onClick={onEdit}
        >
          <Pencil className="h-4 w-4" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="h-11 w-11 md:h-9 md:w-9"
          aria-label={`Remove ${f.name}`}
          title="Remove"
          onClick={onRemove}
        >
          <Trash2 className="h-4 w-4" />
        </Button>
        <button
          type="button"
          role="switch"
          aria-checked={shown}
          aria-label={`Show ${f.name} on the calendar`}
          title={shown ? "Shown on the calendar" : "Hidden from the calendar"}
          onClick={() => showMutation.mutate(!shown)}
          className="relative inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center"
        >
          <span
            aria-hidden
            className={cn(
              "relative h-6 w-11 rounded-full border border-border transition-colors",
              shown ? "bg-primary" : "bg-muted",
            )}
          >
            <span
              className={cn(
                "absolute top-0.5 left-0.5 h-[18px] w-[18px] rounded-full bg-background shadow transition-transform",
                shown && "translate-x-5",
              )}
            />
          </span>
        </button>
      </div>
    </div>
  );
}

// FeedForm adds a calendar, or edits one: its name, colour, and (to replace
// it) its address, which is never shown back.
function FeedForm({ feed, onDone, onCancel }: { feed?: CalendarFeed; onDone: () => void; onCancel: () => void }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState(feed?.name ?? "");
  const [address, setAddress] = useState("");
  const [color, setColor] = useState<KanbanLabelColor | null>(feed?.color ?? null);
  const idBase = feed ? `feed-${feed.id}` : "feed-new";
  // One id for this form's new feed, so submitting again after a failed
  // request can't add it twice.
  const [newFeedId] = useState(newId);

  const mutation = useMutation({
    mutationFn: (input: CalendarFeedInput) => (feed ? editCalendarFeed(feed.id, input) : createCalendarFeed({ ...input, id: newFeedId })),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: calendarEventsKey });
      onDone();
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const input: CalendarFeedInput = { color };
    const trimmed = name.trim();
    if (feed) {
      if (trimmed && trimmed !== feed.name) input.name = trimmed;
      if (address.trim()) input.address = address.trim();
    } else {
      // Left blank, the calendar's own name is taken from Google.
      if (trimmed) input.name = trimmed;
      input.address = address.trim();
    }
    mutation.mutate(input);
  };

  const preview = { name: name.trim() || feed?.name || "Calendar", color };

  return (
    <form onSubmit={submit} className="flex flex-col gap-3" aria-label={feed ? `Edit ${feed.name}` : "Add a calendar"}>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${idBase}-address`}>{feed ? "New secret address (optional)" : "Secret address in iCal format"}</Label>
        <Input
          id={`${idBase}-address`}
          type="url"
          inputMode="url"
          autoComplete="off"
          spellCheck={false}
          required={!feed}
          placeholder="https://calendar.google.com/calendar/ical/…/basic.ics"
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          className="min-h-11 font-mono text-xs"
        />
        {feed && (
          <p className="text-xs text-muted-foreground">
            Now reading {feed.address_hint}. Leave this empty to keep it.
          </p>
        )}
        {feed && <RevealAddress feedId={feed.id} />}
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${idBase}-name`}>Name</Label>
        <Input
          id={`${idBase}-name`}
          maxLength={100}
          placeholder={feed ? undefined : "Taken from the calendar if left empty"}
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="min-h-11"
        />
      </div>
      <fieldset className="flex flex-col gap-1.5">
        <legend className="text-sm font-medium">Colour</legend>
        <div className="mt-1.5 flex flex-wrap gap-1" role="radiogroup" aria-label="Colour">
          {[{ color: null, name: "Automatic" } as { color: KanbanLabelColor | null; name: string }, ...swatches].map((s) => (
            <button
              key={s.color ?? "auto"}
              type="button"
              role="radio"
              aria-checked={color === s.color}
              aria-label={s.name}
              title={s.name}
              onClick={() => setColor(s.color)}
              className="flex h-11 w-11 items-center justify-center rounded-full md:h-8 md:w-8"
            >
              <span
                aria-hidden
                className={cn(
                  "flex h-6 w-6 items-center justify-center rounded-full md:h-5 md:w-5",
                  color === s.color && "ring-2 ring-foreground ring-offset-2 ring-offset-background",
                )}
                style={{ backgroundColor: s.color ? swatchColor[s.color] : feedColor({ ...preview, color: null }) }}
              >
                {s.color === null && <span className="text-[9px] font-semibold text-background">A</span>}
              </span>
            </button>
          ))}
        </div>
      </fieldset>
      {mutation.error && (
        <p className="text-sm text-destructive" role="alert">
          {kanbanErrorText(mutation.error, feed ? "Couldn't change the calendar" : "Couldn't add the calendar")}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="submit" className="min-h-11" disabled={mutation.isPending}>
          {mutation.isPending ? (feed ? "Saving…" : "Reading the calendar…") : feed ? "Save" : "Add calendar"}
        </Button>
        <Button type="button" variant="ghost" className="min-h-11" onClick={onCancel} disabled={mutation.isPending}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

// RevealAddress shows a calendar's secret address when asked, with a way to
// copy it. It is fetched each time and forgotten when hidden.
function RevealAddress({ feedId }: { feedId: string }) {
  const [address, setAddress] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const reveal = useMutation({
    mutationFn: () => revealCalendarAddress(feedId),
    onSuccess: setAddress,
  });

  if (address === null) {
    return (
      <div>
        <Button
          type="button"
          variant="ghost"
          className="min-h-11 px-2 text-xs md:min-h-8"
          disabled={reveal.isPending}
          onClick={() => reveal.mutate()}
        >
          <Eye className="mr-1.5 h-3.5 w-3.5" aria-hidden />
          {reveal.isPending ? "Fetching…" : "Show address"}
        </Button>
        {reveal.error && (
          <p className="text-xs text-destructive">{kanbanErrorText(reveal.error, "Couldn't read the address")}</p>
        )}
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={`feed-${feedId}-secret`} className="text-xs text-muted-foreground">
        Secret address: anyone who has it can read this calendar
      </Label>
      <div className="flex gap-1">
        <Input
          id={`feed-${feedId}-secret`}
          readOnly
          value={address}
          onFocus={(e) => e.currentTarget.select()}
          className="min-h-11 font-mono text-xs"
        />
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-11 w-11 shrink-0"
          aria-label={copied ? "Copied" : "Copy address"}
          title={copied ? "Copied" : "Copy"}
          onClick={() => {
            void navigator.clipboard?.writeText(address).then(() => setCopied(true));
          }}
        >
          <Copy className="h-4 w-4" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-11 w-11 shrink-0"
          aria-label="Hide address"
          title="Hide"
          onClick={() => {
            setAddress(null);
            setCopied(false);
          }}
        >
          <EyeOff className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}
