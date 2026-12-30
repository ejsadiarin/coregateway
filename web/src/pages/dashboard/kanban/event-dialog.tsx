import { CalendarDays, Clock, ExternalLink, MapPin, Video, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetDescription } from "@/components/ui/sheet";
import { useSheetClose, useSheetIsPhone } from "@/components/budget/ledger/use-sheet-close";
import type { CalendarEvent, CalendarFeed } from "@/lib/calendar-feeds";
import { eventText, eventWhen, linkParts, meetingName } from "@/lib/event-details";
import { feedColor } from "./board-logic";
import { CARD_EXIT, CardSheet } from "./card-sheet";

// EventDialog shows an external calendar event in full (coregateway#159):
// when, where, the calendar it's from, a button to join it online, and its
// description with its links. Read-only: it's changed in its own calendar.
// A side panel on a wider screen; on a phone, the window a card opens in
// (coregateway#162).
export function EventDialog({
  event: e,
  feed,
  year,
  onClose,
}: {
  event: CalendarEvent | null;
  feed?: CalendarFeed;
  year: number;
  onClose: () => void;
}) {
  const phone = useSheetIsPhone();
  if (phone) return e && <EventSheet event={e} feed={feed} year={year} onClose={onClose} />;
  return (
    <Sheet open={e !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-2xl">
        <SheetDescription className="sr-only">An event from {feed?.name ?? "a calendar"}</SheetDescription>
        {e && (
          <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] content-start gap-4 overflow-y-auto p-6">
            <Details event={e} feed={feed} year={year} />
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}

// EventSheet is the event on a phone, in the window a card opens in.
function EventSheet({ event, feed, year, onClose }: { event: CalendarEvent; feed?: CalendarFeed; year: number; onClose: () => void }) {
  const sheet = useSheetClose(onClose, CARD_EXIT);
  return (
    <CardSheet open={sheet.open} onDismiss={sheet.close} description={`An event from ${feed?.name ?? "a calendar"}`}>
      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] content-start gap-4 overflow-y-auto overscroll-contain px-5 pt-2 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <Details event={event} feed={feed} year={year} />
      </div>
      <button
        type="button"
        aria-label="Close"
        onClick={sheet.close}
        className="absolute right-1.5 top-1.5 grid h-11 w-11 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <X className="h-4 w-4" aria-hidden />
      </button>
    </CardSheet>
  );
}

const linkClass = "break-words text-primary underline-offset-2 [overflow-wrap:anywhere] hover:underline";

function Details({ event: e, feed, year }: { event: CalendarEvent; feed?: CalendarFeed; year: number }) {
  const color = feed ? feedColor(feed) : "var(--muted-foreground)";
  const text = eventText(e.description);
  const service = e.link ? meetingName(e.link) : "";
  // A place that is itself a link opens; one that's the join link shows as
  // the button alone.
  const place = e.location.trim();
  const placeLink = /^https?:\/\/\S+$/.test(place);
  return (
    <>
      <DialogHeader className="text-left">
        <div className="flex items-start gap-3 pr-6">
          <span aria-hidden className="mt-1.5 h-4 w-1 shrink-0 rounded-full" style={{ backgroundColor: color }} />
          <DialogTitle className="break-words text-base leading-snug">{e.title}</DialogTitle>
        </div>
      </DialogHeader>

      <dl className="grid gap-2.5 text-sm">
        <Line icon={Clock} label="When">
          <span className="font-mono text-xs tabular-nums">{eventWhen(e, year)}</span>
        </Line>
        {place && !(placeLink && place === e.link) && (
          <Line icon={MapPin} label="Where">
            {placeLink ? (
              <a href={place} target="_blank" rel="noopener noreferrer" className={linkClass}>
                {place}
              </a>
            ) : (
              <span className="break-words">{place}</span>
            )}
          </Line>
        )}
        {feed && (
          <Line icon={CalendarDays} label="Calendar">
            {feed.name}
          </Line>
        )}
      </dl>

      {e.link && (
        <Button asChild className="min-h-11 w-full gap-2">
          <a href={e.link} target="_blank" rel="noopener noreferrer">
            <Video className="h-4 w-4" aria-hidden />
            {service ? `Join on ${service}` : "Join meeting"}
            <ExternalLink className="h-3.5 w-3.5 opacity-70" aria-hidden />
          </a>
        </Button>
      )}

      {text && (
        <section aria-label="Description" className="border-t border-border pt-3">
          <p className="whitespace-pre-wrap text-sm [overflow-wrap:anywhere] leading-relaxed text-muted-foreground">
            {linkParts(text).map((p, i) =>
              p.href ? (
                <a key={i} href={p.href} target="_blank" rel="noopener noreferrer" className={linkClass}>
                  {p.text}
                </a>
              ) : (
                <span key={i}>{p.text}</span>
              ),
            )}
          </p>
        </section>
      )}
    </>
  );
}

function Line({
  icon: Icon,
  label,
  children,
}: {
  icon: typeof Clock;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-start gap-2.5">
      <dt className="pt-0.5">
        <Icon className="h-4 w-4 text-muted-foreground" aria-hidden />
        <span className="sr-only">{label}</span>
      </dt>
      <dd className="min-w-0 flex-1">{children}</dd>
    </div>
  );
}
