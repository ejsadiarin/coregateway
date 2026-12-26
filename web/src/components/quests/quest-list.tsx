import { useId, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, ChevronRight, ListChecks, Plus, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EnterItem } from "@/components/ui/enter-item";
import { useBackCloses } from "@/hooks/use-back-closes";
import { useQuests, useQuestSummary } from "@/hooks/use-quests";
import {
  BLANK, afterTap, changesOf, dayOf, daysText, hasParts, isCleared, isTick, noteText, partsLeft, progressText, questsOn, streakText,
} from "@/lib/quests";
import { gameToday, readLadder } from "@/lib/describe";
import { reflectionOf } from "@/lib/speaking";
import { cn } from "@/lib/utils";
import { QUESTS } from "@/lib/messages";
import type { Quest, QuestFields } from "@/types/quest";
import { QuestCheck } from "./quest-check";
import { QuestEditor } from "./quest-editor";
import { QuestManager } from "./quest-manager";
import { QuestSheet } from "./quest-sheet";
import { Reflect } from "./reflect";
import { SpeakingGame } from "./speaking-game";

type Open =
  | { what: "quest"; id: string }
  | { what: "edit"; id: string; back?: boolean }
  | { what: "new"; start: QuestFields; back?: boolean }
  | { what: "manage" };

// lineOf is what a quest's row says under its name today.
function lineOf(q: Quest, date: string): string {
  if (q.kind === "speak") return `Today: ${gameToday(date, readLadder()).name}`;
  if (q.kind === "reflect") return reflectionOf(date).title;
  if (hasParts(q) && !isCleared(q, date)) return partsLeft(q, date);
  return noteText(q.detail) || daysText(q.days);
}

// QuestList is today's quests on Home, and everything a tap on one opens.
// Given onAll it is Home's tile on a phone (coregateway#238, #253): closer rows,
// and a heading that opens the whole list, where they are edited.
export function QuestList({ className, onAll }: { className?: string; onAll?: () => void }) {
  const tile = onAll !== undefined;
  const title = useId();
  const { quests, today, isLoading, failed, retry, setProgress, setParts, add, edit, remove, discard } = useQuests();
  const { summary } = useQuestSummary();
  const [open, setOpen] = useState<Open | null>(null);
  const close = () => setOpen(null);
  const todays = questsOn(quests ?? [], today);
  const cleared = todays.filter((q) => isCleared(q, today)).length;
  const picked = open && "id" in open ? quests?.find((q) => q.id === open.id) : undefined;
  // Reflect fills the screen rather than opening a sheet, which closes on
  // Back by itself.
  useBackCloses(open?.what === "quest" && picked?.kind === "reflect", close);

  return (
    <section id={QUESTS} className={cn("scroll-mt-4", className)} aria-labelledby={title}>
      {tile ? (
        <div className="flex items-center">
          <h2 id={title} className="min-w-0 flex-1">
            <button type="button" onClick={onAll} aria-label="Daily quests" className="flex min-h-13 w-full items-center gap-3 pr-2 pl-3.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
              <span className="text-lg font-semibold tracking-tight">Daily quests</span>
              {/* One piece a quest, filled as they are cleared. */}
              <span className="flex flex-1 gap-1" aria-hidden>
                {todays.map((q, i) => (
                  <span key={q.id} className={cn("h-1 flex-1 rounded-full transition-colors duration-300", i < cleared ? "bg-[var(--chart-2)]" : "bg-muted")} />
                ))}
              </span>
              {todays.length > 0 && (
                <span role="img" className="font-mono text-xs font-semibold tabular-nums" aria-label={`${cleared} of ${todays.length} cleared`}>
                  {cleared}/{todays.length}
                </span>
              )}
              <ChevronRight className="-mr-1 size-3.5 text-muted-foreground" aria-hidden />
            </button>
          </h2>
          {/* Status, one tap from Home (coregateway#257). */}
          <Link to="/dashboard/status" aria-label="Status" className="group mr-1.5 grid size-11 shrink-0 place-items-center rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
            <span className="grid size-8 place-items-center rounded-lg bg-primary/10 text-primary transition-transform group-active:scale-90">
              <Sparkles className="size-4" aria-hidden />
            </span>
          </Link>
        </div>
      ) : (
        <div className="flex min-h-11 items-center gap-3">
          <h2 id={title} className="flex-1 text-xl font-semibold tracking-tight">
            Daily quests
          </h2>
          {todays.length > 0 && (
            <span className="font-mono text-xs tabular-nums text-muted-foreground" aria-label={`${cleared} of ${todays.length} cleared`}>
              {cleared}/{todays.length}
            </span>
          )}
          {quests && (
            <>
              <Button variant="ghost" size="icon" className="size-11 text-muted-foreground" aria-label="Edit quests" onClick={() => setOpen({ what: "manage" })}>
                <ListChecks className="h-4 w-4" aria-hidden />
              </Button>
              <Link to="/dashboard/status" className="-mr-2 inline-flex min-h-11 items-center gap-1.5 px-2 text-sm font-medium text-primary">
                <Sparkles className="size-4" aria-hidden />
                Status
              </Link>
            </>
          )}
        </div>
      )}

      {isLoading ? (
        <div className={cn("space-y-3 pt-2", tile && "px-3.5 pb-3.5")} role="status" aria-label="Loading quests">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-12 animate-pulse rounded bg-muted" />
          ))}
        </div>
      ) : failed ? (
        <div className={cn("flex items-center gap-3 py-2 text-sm text-muted-foreground", tile && "flex-wrap px-3.5")}>
          <p className="flex-1">Couldn't load your quests.</p>
          <Button variant="outline" className="min-h-11" onClick={retry}>
            Retry
          </Button>
        </div>
      ) : todays.length === 0 ? (
        <p className={cn("py-3 text-muted-foreground", tile && "px-3.5")}>Nothing set for today. Rest counts too.</p>
      ) : (
        <ul className={cn("divide-y divide-border border-border", tile ? "border-t" : "border-y")}>
          {todays.map((q, i) => {
            const done = isCleared(q, today);
            const { progress, goal } = dayOf(q, today);
            const streak = summary?.streaks.find((s) => s.id === q.id)?.days ?? 0;
            return (
              <EnterItem key={q.id} index={i}>
                <div className={cn("flex items-center", tile ? "gap-0.5 pl-3" : "gap-2")}>
                  <QuestCheck
                    share={Math.min(1, progress / goal)}
                    cleared={done}
                    label={
                      hasParts(q)
                        ? `Open ${q.title}'s parts`
                        : done
                          ? `Undo ${q.title}`
                          : isTick(q)
                            ? `Complete ${q.title}`
                            : `Add ${q.step}${q.unit && ` ${q.unit}`} to ${q.title}`
                    }
                    // A quest with parts can't say which part a tap meant.
                    onClick={() => (hasParts(q) ? setOpen({ what: "quest", id: q.id }) : void setProgress(q, afterTap(q, today)))}
                  />
                  <button type="button" className={cn("flex min-w-0 flex-1 items-center text-left", tile ? "min-h-14 gap-2 py-1.5 pr-3" : "min-h-16 gap-3 py-2")} onClick={() => setOpen({ what: "quest", id: q.id })}>
                    <span className="min-w-0 flex-1">
                      <span className={cn("block font-medium transition-colors wrap-anywhere", tile && "line-clamp-2 leading-tight", done && "text-muted-foreground line-through decoration-muted-foreground/50")}>
                        {q.title}
                      </span>
                      <span className={cn("leading-snug text-muted-foreground wrap-anywhere", tile ? "mt-0.5 line-clamp-2 text-[0.8125rem]" : "block text-sm")}>{lineOf(q, today)}</span>
                    </span>
                    {(!isTick(q) || streak > 1) && (
                      <span className="shrink-0 font-mono text-[11px] tabular-nums text-muted-foreground">
                        {isTick(q) ? streakText(streak) : progressText(q, today)}
                      </span>
                    )}
                  </button>
                </div>
                {q.queued?.state === "refused" && (
                  <p role="alert" className={cn("flex items-center gap-2 pb-2 text-xs text-destructive", tile && "pl-3")}>
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden />
                    <span className="flex-1">Couldn't save: {q.queued.reason}</span>
                    <Button variant="ghost" className="min-h-11" onClick={() => void discard(q)}>
                      Dismiss
                    </Button>
                  </p>
                )}
              </EnterItem>
            );
          })}
        </ul>
      )}

      {quests && !tile && (
        <Button variant="ghost" className="-ml-3 mt-1 min-h-11 text-muted-foreground" onClick={() => setOpen({ what: "new", start: BLANK })}>
          <Plus className="h-4 w-4" aria-hidden /> Write your own
        </Button>
      )}

      {open?.what === "quest" && picked && picked.kind === "plain" && (
        <QuestSheet
          quest={picked}
          date={today}
          onProgress={(n) => void setProgress(picked, n)}
          onParts={(counts) => void setParts(picked, counts)}
          onEdit={() => setOpen({ what: "edit", id: picked.id })}
          onClose={close}
        />
      )}
      {open?.what === "quest" && picked && picked.kind === "speak" && (
        <SpeakingGame date={today} cleared={isCleared(picked, today)} onFinish={() => void setProgress(picked, picked.goal)} onClose={close} />
      )}
      {open?.what === "quest" && picked && picked.kind === "reflect" && (
        <Reflect date={today} onFinish={() => void setProgress(picked, picked.goal)} onClose={close} />
      )}
      {open?.what === "edit" && picked && (
        <QuestEditor
          key={picked.id}
          start={picked}
          quest={picked}
          onSave={(fields) => {
            void edit(picked, changesOf(picked, fields));
            setOpen(open.back ? { what: "manage" } : null);
          }}
          onArchive={(archived) => {
            void edit(picked, { archived });
            setOpen(open.back ? { what: "manage" } : null);
          }}
          onDelete={() => {
            void remove(picked);
            setOpen(open.back ? { what: "manage" } : null);
          }}
          onClose={() => setOpen(open.back ? { what: "manage" } : null)}
        />
      )}
      {open?.what === "new" && (
        <QuestEditor
          start={open.start}
          onSave={(fields) => {
            void add([fields]);
            setOpen(open.back ? { what: "manage" } : null);
          }}
          onClose={() => setOpen(open.back ? { what: "manage" } : null)}
        />
      )}
      {open?.what === "manage" && (
        <QuestManager
          quests={quests ?? []}
          onEdit={(q) => setOpen({ what: "edit", id: q.id, back: true })}
          onNew={(start) => setOpen({ what: "new", start: start ?? BLANK, back: true })}
          onMove={(q, position) => void edit(q, { position })}
          onClose={close}
        />
      )}
    </section>
  );
}
