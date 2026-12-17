import { useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, ListChecks, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EnterItem } from "@/components/ui/enter-item";
import { useQuests, useQuestSummary } from "@/hooks/use-quests";
import { BLANK, STARTERS, afterTap, changesOf, dayOf, daysText, isCleared, isTick, progressText, questsOn, streakText } from "@/lib/quests";
import { gameOf, reflectionOf } from "@/lib/speaking";
import { cn } from "@/lib/utils";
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
  if (q.kind === "speak") return `Today: ${gameOf(date).name}`;
  if (q.kind === "reflect") return reflectionOf(date).title;
  return q.detail || daysText(q.days);
}

// QuestList is today's quests on Home, and everything a tap on one opens.
export function QuestList({ className }: { className?: string }) {
  const { quests, today, isLoading, failed, retry, setProgress, add, edit, remove, discard } = useQuests();
  const { summary } = useQuestSummary();
  const [open, setOpen] = useState<Open | null>(null);
  const close = () => setOpen(null);
  const todays = questsOn(quests ?? [], today);
  const cleared = todays.filter((q) => isCleared(q, today)).length;
  const picked = open && "id" in open ? quests?.find((q) => q.id === open.id) : undefined;
  const none = quests !== undefined && quests.length === 0;

  return (
    <section className={className} aria-labelledby="quests-title">
      <div className="flex min-h-11 items-center gap-3">
        <h2 id="quests-title" className="flex-1 text-xl font-semibold tracking-tight">
          Daily quests
        </h2>
        {todays.length > 0 && (
          <span className="font-mono text-xs tabular-nums text-muted-foreground" aria-label={`${cleared} of ${todays.length} cleared`}>
            {cleared}/{todays.length}
          </span>
        )}
        {!none && quests && (
          <>
            <Button variant="ghost" size="icon" className="size-11 text-muted-foreground" aria-label="Edit quests" onClick={() => setOpen({ what: "manage" })}>
              <ListChecks className="h-4 w-4" aria-hidden />
            </Button>
            <Link to="/dashboard/status" className="-mr-2 inline-flex min-h-11 items-center px-2 text-sm font-medium text-primary">
              Status
            </Link>
          </>
        )}
      </div>

      {isLoading ? (
        <div className="space-y-3 pt-2" role="status" aria-label="Loading quests">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-12 animate-pulse rounded bg-muted" />
          ))}
        </div>
      ) : failed ? (
        <div className="flex items-center gap-3 py-2 text-sm text-muted-foreground">
          <p className="flex-1">Couldn't load your quests.</p>
          <Button variant="outline" className="min-h-11" onClick={retry}>
            Retry
          </Button>
        </div>
      ) : none ? (
        <Starters onAdd={add} onNew={() => setOpen({ what: "new", start: BLANK })} />
      ) : todays.length === 0 ? (
        <p className="py-3 text-muted-foreground">Nothing set for today. Rest counts too.</p>
      ) : (
        <ul className="divide-y divide-border border-y border-border">
          {todays.map((q, i) => {
            const done = isCleared(q, today);
            const { progress, goal } = dayOf(q, today);
            const streak = summary?.streaks.find((s) => s.id === q.id)?.days ?? 0;
            return (
              <EnterItem key={q.id} index={i}>
                <div className="flex items-center gap-2">
                  <QuestCheck
                    share={Math.min(1, progress / goal)}
                    cleared={done}
                    label={done ? `Undo ${q.title}` : isTick(q) ? `Complete ${q.title}` : `Add ${q.step}${q.unit && ` ${q.unit}`} to ${q.title}`}
                    onClick={() => void setProgress(q, afterTap(q, today))}
                  />
                  <button type="button" className="flex min-h-16 min-w-0 flex-1 items-center gap-3 py-2 text-left" onClick={() => setOpen({ what: "quest", id: q.id })}>
                    <span className="min-w-0 flex-1">
                      <span className={cn("block font-medium transition-colors", done && "text-muted-foreground line-through decoration-muted-foreground/50")}>
                        {q.title}
                      </span>
                      <span className="block text-sm leading-snug text-muted-foreground">{lineOf(q, today)}</span>
                    </span>
                    {(!isTick(q) || streak > 1) && (
                      <span className="shrink-0 font-mono text-[11px] tabular-nums text-muted-foreground">
                        {isTick(q) ? streakText(streak) : progressText(q, today)}
                      </span>
                    )}
                  </button>
                </div>
                {q.queued?.state === "refused" && (
                  <p role="alert" className="flex items-center gap-2 pb-2 text-xs text-destructive">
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

      {open?.what === "quest" && picked && picked.kind === "plain" && (
        <QuestSheet
          quest={picked}
          date={today}
          onProgress={(n) => void setProgress(picked, n)}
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

// Starters offers the five quests to someone with none: leave out any, or
// change one before adding it.
function Starters({ onAdd, onNew }: { onAdd: (quests: QuestFields[]) => Promise<void>; onNew: () => void }) {
  const [offers, setOffers] = useState(() => STARTERS.map((fields) => ({ fields, on: true })));
  const [editing, setEditing] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  const chosen = offers.filter((o) => o.on);
  const set = (at: number, more: Partial<(typeof offers)[number]>) =>
    setOffers((all) => all.map((o, i) => (i === at ? { ...o, ...more } : o)));
  return (
    <div>
      <p className="max-w-[48ch] pb-2 text-sm text-muted-foreground">
        Five small things to do each day. Untick any you don't want, or tap one to change it first.
      </p>
      <ul className="divide-y divide-border border-y border-border">
        {offers.map(({ fields, on }, i) => (
          <li key={i} className="flex items-center gap-1">
            <label className="-ml-3 grid size-11 shrink-0 cursor-pointer place-items-center">
              <input
                type="checkbox"
                checked={on}
                aria-label={`Include ${fields.title}`}
                onChange={() => set(i, { on: !on })}
                className="size-5 accent-[var(--primary)]"
              />
            </label>
            <button type="button" className={cn("min-h-16 min-w-0 flex-1 py-2 text-left", !on && "opacity-50")} onClick={() => setEditing(i)}>
              <span className="block font-medium">{fields.title}</span>
              <span className="block text-sm leading-snug text-muted-foreground">
                {fields.detail}
                {fields.goal > 1 && `, ${fields.goal} ${fields.unit}`}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2 pt-3">
        <Button
          className="min-h-11"
          disabled={chosen.length === 0 || adding}
          onClick={() => {
            setAdding(true);
            void onAdd(chosen.map((o) => o.fields)).finally(() => setAdding(false));
          }}
        >
          {chosen.length === offers.length ? "Add these five" : `Add ${chosen.length}`}
        </Button>
        <Button variant="ghost" className="min-h-11" onClick={onNew}>
          <Plus className="h-4 w-4" aria-hidden /> Write my own
        </Button>
      </div>
      {editing !== null && (
        <QuestEditor
          start={offers[editing].fields}
          offered
          onSave={(fields) => {
            set(editing, { fields, on: true });
            setEditing(null);
          }}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}
