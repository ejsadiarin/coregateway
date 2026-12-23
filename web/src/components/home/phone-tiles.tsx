import { Suspense, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { formatDistanceToNowStrict, parseISO } from "date-fns";
import { motion } from "motion/react";
import { Link, useNavigate } from "react-router-dom";
import { NudgeBanner } from "@/components/budget/nudge-banner";
import { WaitingLine } from "@/components/budget/waiting-line";
import { QuestList } from "@/components/quests/quest-list";
import { Odometer } from "@/components/ui/odometer";
import { useAuth } from "@/contexts/auth-context";
import { useOutbox } from "@/contexts/outbox-context";
import { useComingUp, useNextAhead } from "@/hooks/use-coming-up";
import { useDueToday, useLatestNotes } from "@/hooks/use-home";
import { useOutlook } from "@/hooks/use-outlook";
import { useQuests } from "@/hooks/use-quests";
import { useToday } from "@/hooks/use-today";
import { todayISODate } from "@/lib/budget-period";
import { dayMoney, figureSize, wholePeso } from "@/lib/day-money";
import { clockLabel } from "@/lib/format";
import { growPage } from "@/lib/grow-page";
import { fetchKanbanBoard, fetchKanbanBoards } from "@/lib/kanban";
import { formatDay } from "@/lib/kanban-schedule";
import { lazyPart } from "@/lib/lazy-page";
import { isCleared, questsOn } from "@/lib/quests";
import { cn } from "@/lib/utils";
import { defaultBoardOf } from "@/pages/dashboard/kanban/board-logic";
import { withQueuedBoard, withQueuedBoards } from "@/pages/dashboard/kanban/kanban-outbox";
import { StatusIcon } from "@/pages/dashboard/kanban/kanban-ui";
import { DailyQuote } from "./daily-quote";
import { noteLabel } from "./latest-notes-card";
import { QuestsPanel } from "./quests-panel";
import { ServiceHealthLine } from "./service-health-line";

// Below the fold, and big: Home shows first, then this.
const CalendarTile = lazyPart(() => import("./calendar-card").then((m) => ({ default: m.CalendarTile })));

const TILE = "relative block overflow-hidden rounded-xl border border-border bg-card text-left outline-none focus-visible:ring-2 focus-visible:ring-ring";
const CAPS = "font-mono text-[10px] uppercase text-muted-foreground";

const Label = ({ children, end, narrow }: { children: ReactNode; end?: ReactNode; narrow?: boolean }) => (
  <span className={cn("flex items-baseline justify-between gap-2 leading-5", CAPS, narrow ? "tracking-[0.06em]" : "tracking-[0.12em]")}>
    <span className={cn(narrow ? "leading-4" : "truncate")}>{children}</span>
    {end}
  </span>
);
const Waiting = ({ className }: { className?: string }) => <span className={cn("mt-2 block h-6 animate-pulse rounded bg-muted", className)} />;

// Tile is a part of Core at a glance; a tap opens the page out of it.
function Tile({ to, label, className, children }: { to: string; label: string; className?: string; children: ReactNode }) {
  const navigate = useNavigate();
  const open = (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    growPage(e.currentTarget, () => void navigate(to));
  };
  return (
    <Link to={to} onClick={open} aria-label={label} className={cn(TILE, "transition-[scale] duration-150 active:scale-[0.98]", className)}>
      {children}
    </Link>
  );
}

// PhoneTiles is Home under the sky on a phone (coregateway#238): the day's
// quests, ticked on the tile, beside the day's money and the next event; then
// Core's reminder, the cards due, the last note and the calendar.
export function PhoneTiles() {
  const { isAdmin } = useAuth();
  const { quests, today } = useQuests();
  const todays = questsOn(quests ?? [], today);
  const cleared = todays.filter((q) => isCleared(q, today)).length;
  const done = todays.length > 0 && cleared === todays.length;
  // With every quest cleared as Home opens, what's coming up takes the wide
  // place. Ticking the last one later never does it, so nothing moves under
  // the finger. A quest still open always brings them back: the list Home
  // opens on is the last one seen, which may be part of it (coregateway#245).
  const [calm, setCalm] = useState<boolean | null>(null);
  if (quests && (calm === null || (calm && !done))) setCalm(done);
  const [allQuests, setAllQuests] = useState(false);
  const questsTile = useRef<HTMLDivElement>(null);
  const openQuests = () => setAllQuests(true);

  return (
    <div className="space-y-2 px-3 pt-3 pb-6">
      <NudgeBanner />
      <div className="grid grid-cols-[minmax(0,7fr)_minmax(0,3fr)] gap-2">
        {calm && <NextTile wide />}
        <div ref={questsTile} className={cn(calm ? "min-h-32" : "row-span-2", allQuests && "invisible")}>
          {calm ? (
            <button type="button" onClick={openQuests} aria-label={`Daily quests, ${cleared} of ${todays.length} cleared`} className={cn(TILE, "flex size-full flex-col px-3 py-3")}>
              <Label narrow>Quests</Label>
              <span className="mt-1 font-semibold leading-tight">{done ? "All cleared" : `${cleared} of ${todays.length}`}</span>
              <span className="mt-auto flex gap-1" aria-hidden>
                {todays.map((q) => (
                  <span key={q.id} className={cn("h-1.5 flex-1 rounded-full", isCleared(q, today) ? "bg-[var(--chart-2)]" : "bg-muted")} />
                ))}
              </span>
            </button>
          ) : (
            <QuestList onAll={openQuests} className={cn(TILE, "h-full")} />
          )}
        </div>
        <MoneyTile />
        {!calm && <NextTile />}
      </div>
      <DailyQuote className="px-1.5 py-3" />
      <BoardTile />
      <NoteTile />
      <Suspense fallback={<div className="h-120 animate-pulse rounded-xl border border-border bg-card" />}>
        <CalendarTile />
      </Suspense>
      {isAdmin && <ServiceHealthLine className="min-h-11 px-1.5" />}
      {allQuests && <QuestsPanel from={() => questsTile.current?.getBoundingClientRect() ?? null} onClose={() => setAllQuests(false)} />}
    </div>
  );
}

function MoneyTile() {
  const today = todayISODate();
  const { data, isLoading } = useOutlook();
  const money = data && dayMoney(data.today);
  const figure = money ? wholePeso(money.amount) : "";
  return (
    <Tile to={`/dashboard/budget?period=day&date=${today}`} label="Money today" className="min-h-32">
      <span data-testid="money-tile" className="absolute inset-0" style={{ containerType: "size" }}>
        {/* The day's money, which drains as it is spent. */}
        {money && (
          <motion.span
            aria-hidden
            className="absolute inset-0 border-t-2 border-primary bg-primary/20"
            initial={false}
            animate={{ y: `${(1 - money.share) * 100}%` }}
            transition={{ type: "spring", duration: 0.9, bounce: 0.18 }}
          />
        )}
        <span className="relative flex size-full flex-col px-3 py-3">
          <Label narrow>{money?.over ? "Over" : "Left today"}</Label>
          {money ? (
            <>
              <span
                className={cn("mt-1 font-semibold leading-none tracking-tight tabular-nums", money.over && "text-destructive")}
                style={{ fontSize: `min(2.25rem, ${figureSize(figure.length)}cqw)` }}
              >
                <Odometer value={Math.floor(money.amount)} format={wholePeso} />
              </span>
              <span className="mt-auto text-xs">{wholePeso(money.spent)} spent</span>
              <WaitingLine from={today} to={today} className="text-[10px]" />
            </>
          ) : isLoading ? (
            <Waiting />
          ) : (
            <span className="mt-1 text-xs text-muted-foreground">Couldn't load your money.</span>
          )}
        </span>
      </span>
    </Tile>
  );
}

// NextTile is the next event: the first thing still ahead today or, with
// nothing left today, on the days after it (coregateway#240).
function NextTile({ wide }: { wide?: boolean }) {
  const today = useToday();
  const { rows, loading, missing } = useComingUp();
  const left = rows.filter((r) => !r.warn);
  const next = left[0];
  const ahead = useNextAhead(!loading && !next);
  const year = Number(today.slice(0, 4));
  const waiting = !next && (loading || (ahead.loading && !ahead.next));
  const shown = next
    ? { title: next.title, day: `Today, ${formatDay(today, year).split(" ").slice(1).join(" ")}`, time: next.when === "Today" ? null : next.when }
    : ahead.next && { title: ahead.next.title, day: formatDay(ahead.next.day, year), time: ahead.next.time && clockLabel(ahead.next.time) };
  return (
    <Tile to="/dashboard/kanban/calendar" label="Next event" className={cn("flex flex-col", wide ? "row-span-2 min-h-68 px-3.5 py-3" : "min-h-32 px-3 py-3")}>
      <Label narrow={!wide}>{wide && left.length > 1 ? "Coming up today" : "Next event"}</Label>
      {waiting ? (
        <Waiting className={wide ? "h-28" : "h-12"} />
      ) : !shown ? (
        <span className={cn("mt-1 leading-snug text-muted-foreground", !wide && "text-xs")}>
          {missing.length > 0 || ahead.failed ? "Couldn't load your events." : "Nothing coming up."}
        </span>
      ) : wide && left.length > 1 ? (
        <span className="mt-2.5 flex flex-col gap-3">
          {left.slice(0, 4).map((r) => (
            <span key={r.key}>
              <span className="block font-mono text-[11px] tabular-nums text-muted-foreground">{r.when}</span>
              <span className="line-clamp-2 font-medium leading-snug wrap-anywhere">{r.title}</span>
            </span>
          ))}
          {left.length > 4 && <span className="text-sm text-muted-foreground">And {left.length - 4} more</span>}
        </span>
      ) : (
        <>
          <span className={cn("mt-1 line-clamp-4 font-medium wrap-anywhere", wide ? "text-lg leading-snug" : "text-[0.9375rem] leading-tight")}>{shown.title}</span>
          <span className="mt-auto pt-2 font-mono text-[11px] leading-4 tabular-nums text-muted-foreground">
            <span className="block text-foreground">{shown.day}</span>
            {shown.time && <span className="block">{shown.time}</span>}
            {left.length > 1 && <span className="block">+{left.length - 1} more</span>}
          </span>
        </>
      )}
    </Tile>
  );
}

const SHOWN = 3;

function BoardTile() {
  const outbox = useOutbox();
  const due = useDueToday();
  const { rows } = useComingUp();
  const slips = rows.filter((r) => r.warn);
  const boardsQuery = useQuery({ queryKey: ["kanban", "boards"], queryFn: fetchKanbanBoards });
  const id = defaultBoardOf(withQueuedBoards(boardsQuery.data, outbox.items))?.id ?? "";
  const boardQuery = useQuery({ queryKey: ["kanban", "board", id], queryFn: () => fetchKanbanBoard(id), enabled: id !== "" });
  const board = withQueuedBoard(boardQuery.data, outbox.items, id);
  const all = (board?.columns ?? []).flatMap((c) => c.cards ?? []).filter((c) => !c.archived_at);
  const count = (status: string) => all.filter((c) => c.status === status).length;
  const [finished, doing, todo] = [count("done"), count("in_progress"), count("todo")];
  const cards = due.data?.cards ?? [];
  return (
    <Tile to="/dashboard/kanban" label="Cards due today" className="flex min-h-20 flex-col px-3.5 py-3">
      <Label end={board && <span className="shrink-0">{doing} in progress</span>}>Due today</Label>
      <span className="mt-1.5 mb-3 flex flex-col gap-1.5">
        {cards.slice(0, SHOWN).map((c) => (
          <span key={c.id} className="flex items-center gap-2.5 font-medium">
            <StatusIcon status={c.status} />
            <span className="min-w-0 truncate">{c.title}</span>
          </span>
        ))}
        {cards.length > SHOWN && <span className="text-sm text-muted-foreground">And {cards.length - SHOWN} more</span>}
        {cards.length === 0 &&
          (due.isLoading ? (
            <Waiting className="mt-0" />
          ) : (
            <span className="text-muted-foreground">{due.isError ? "Couldn't load your cards." : "No cards due today."}</span>
          ))}
        {slips.map((s) => (
          <span key={s.key} className="text-sm text-[var(--chart-4)]">
            {s.title}, {s.detail}
          </span>
        ))}
      </span>
      {all.length > 0 && (
        <span role="img" aria-label={`${board?.name}: ${finished} done, ${doing} in progress, ${todo} to do`} className="mt-auto flex h-1.5 gap-1">
          {[
            { n: finished, colour: "var(--chart-2)" },
            { n: doing, colour: "var(--chart-4)" },
            { n: todo, colour: "var(--muted)" },
          ].map(({ n, colour }) => n > 0 && <span key={colour} className="rounded-full" style={{ flexGrow: n, background: colour }} />)}
        </span>
      )}
    </Tile>
  );
}

function NoteTile() {
  const { data, isLoading, error } = useLatestNotes();
  const note = data?.[0];
  return (
    <Tile to="/dashboard/feed" label="Last note" className="flex min-h-20 flex-col px-3.5 py-3">
      <Label end={note && <span className="shrink-0">{formatDistanceToNowStrict(parseISO(note.posted_at), { addSuffix: true })}</span>}>Last note</Label>
      {isLoading ? <Waiting /> : <span className={cn("mt-1 line-clamp-3 whitespace-pre-line leading-snug wrap-anywhere", !note && "text-muted-foreground")}>{error ? "Couldn't load your notes." : note ? noteLabel(note) : "No notes yet."}</span>}
    </Tile>
  );
}
