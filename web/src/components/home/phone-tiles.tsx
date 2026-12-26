import { Suspense, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { formatDistanceToNowStrict, parseISO } from "date-fns";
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
import { useToday } from "@/hooks/use-today";
import { todayISODate } from "@/lib/budget-period";
import { addDays } from "@/lib/daily";
import { dayMoney, wholePeso } from "@/lib/day-money";
import { clockLabel } from "@/lib/format";
import { growPage } from "@/lib/grow-page";
import { fetchKanbanBoard, fetchKanbanBoards } from "@/lib/kanban";
import { formatDay } from "@/lib/kanban-schedule";
import { lazyPart } from "@/lib/lazy-page";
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

const Label = ({ children, end }: { children: ReactNode; end?: ReactNode }) => (
  <span className={cn("flex items-baseline justify-between gap-2 leading-5 tracking-[0.12em]", CAPS)}>
    <span className="truncate">{children}</span>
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

// PhoneTiles is Home under the sky on a phone (coregateway#238, #253): what
// needs doing first, the nudges and the day's quests, ticked on the tile;
// the day's money and the next event as one thin row under them; then Core's
// reminder, the cards due, the last note and the calendar.
export function PhoneTiles() {
  const { isAdmin } = useAuth();
  const [allQuests, setAllQuests] = useState(false);
  const questsTile = useRef<HTMLDivElement>(null);

  return (
    <div className="space-y-2 px-3 pt-3 pb-6">
      <NudgeBanner />
      <div ref={questsTile} className={cn(allQuests && "invisible")}>
        <QuestList onAll={() => setAllQuests(true)} className={TILE} />
      </div>
      <div className="flex items-stretch divide-x divide-border text-[0.8125rem]">
        <MoneyLine />
        <NextLine />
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

const LINE = "flex min-h-11 items-center rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring active:bg-muted/60";

// MoneyLine is what is left of today's budget, in a few characters.
function MoneyLine() {
  const today = todayISODate();
  const { data, isLoading } = useOutlook();
  const money = data && dayMoney(data.today);
  return (
    <Link
      to={`/dashboard/budget?period=day&date=${today}`}
      aria-label={money ? `Money today: ${wholePeso(money.amount)} ${money.over ? "over" : "left"}, ${wholePeso(money.spent)} spent` : "Money today"}
      data-testid="money-line"
      className={cn(LINE, "shrink-0 px-1.5 pr-3")}
    >
      {money ? (
        <span>
          <span className={cn("font-medium tabular-nums", money.over && "text-destructive")}>
            <Odometer value={Math.floor(money.amount)} format={wholePeso} />
          </span>{" "}
          <span className="text-muted-foreground">{money.over ? "over" : "left"}</span>
          <WaitingLine from={today} to={today} className="text-[10px]" />
        </span>
      ) : isLoading ? (
        <Waiting className="mt-0 h-4 w-16" />
      ) : (
        <span className="text-muted-foreground">Couldn't load money</span>
      )}
    </Link>
  );
}

// NextLine is the next event: the first thing still ahead today or, with
// nothing left today, on the days after it (coregateway#240). A day within
// the week is its weekday and time, a later one its date.
function NextLine() {
  const today = useToday();
  const { rows, loading, missing } = useComingUp();
  const next = rows.find((r) => !r.warn);
  const ahead = useNextAhead(!loading && !next);
  const waiting = !next && (loading || (ahead.loading && !ahead.next));
  const year = Number(today.slice(0, 4));
  let shown: { title: string; when: string; full: string } | undefined;
  if (next) {
    shown = { title: next.title, when: next.when, full: `${formatDay(today, year)}${next.when === "Today" ? "" : `, ${next.when}`}` };
  } else if (ahead.next) {
    const { title, day, time } = ahead.next;
    const date = formatDay(day, year);
    const clock = time && clockLabel(time);
    shown = { title, when: clock && day < addDays(today, 7) ? `${date.split(" ")[0]} ${clock}` : date, full: clock ? `${date}, ${clock}` : date };
  }
  return (
    <Link
      to="/dashboard/kanban/calendar"
      aria-label={shown ? `Next event: ${shown.title}, ${shown.full}` : "Next event"}
      className={cn(LINE, "min-w-0 flex-1 gap-2 pr-1.5 pl-3")}
    >
      {waiting ? (
        <Waiting className="mt-0 h-4 w-full" />
      ) : shown ? (
        <>
          <span className="min-w-0 flex-1 truncate">{shown.title}</span>
          <span className="shrink-0 font-mono text-[11px] tabular-nums text-muted-foreground">{shown.when}</span>
        </>
      ) : (
        <span className="truncate text-muted-foreground">{missing.length > 0 || ahead.failed ? "Couldn't load your events." : "Nothing coming up."}</span>
      )}
    </Link>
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
