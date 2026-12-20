import { Check, ExternalLink, Minus, Plus } from "lucide-react";
import { BottomSheet } from "@/components/budget/ledger/bottom-sheet";
import { Button } from "@/components/ui/button";
import { FillBar } from "@/components/ui/fill-bar";
import { Odometer } from "@/components/ui/odometer";
import { cn } from "@/lib/utils";
import { countsOn, dayOf, daysText, hasParts, isTick, linkOf, noteText, partTap, partsOf } from "@/lib/quests";
import type { Quest, QuestPart } from "@/types/quest";

// Guide is the link in a quest's note, as a button that opens it (the NSDR
// quest's video, coregateway#224).
function Guide({ href }: { href: string }) {
  const host = new URL(href).hostname.replace(/^www\./, "");
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-md border border-border px-3 text-sm font-medium text-primary active:bg-muted"
    >
      <ExternalLink className="h-4 w-4" aria-hidden />
      Open the guide
      <span className="font-normal text-muted-foreground">{host}</span>
    </a>
  );
}

// PartRow is one part of a quest with parts: a tick, or a count with its
// own buttons and bar.
function PartRow({ part, count, onCount }: { part: QuestPart; count: number; onCount: (n: number) => void }) {
  const done = count >= part.goal;
  const unit = part.unit ? ` ${part.unit}` : "";
  if (part.goal === 1) {
    return (
      <li className="flex min-h-14 items-center gap-3 lg:rounded-xl lg:border lg:border-border lg:px-4 lg:py-3">
        <span className={cn("flex-1 font-medium", done && "text-muted-foreground line-through decoration-muted-foreground/50")}>{part.name}</span>
        <Button
          variant={done ? "outline" : "default"}
          className="h-11 min-w-28"
          aria-pressed={done}
          aria-label={done ? `${part.name}: not done yet` : `${part.name}: mark done`}
          onClick={() => onCount(partTap(part, count))}
        >
          {done ? <Check className="h-4 w-4" aria-hidden /> : null}
          {done ? "Done" : "Mark done"}
        </Button>
      </li>
    );
  }
  return (
    <li className="py-2 lg:rounded-xl lg:border lg:border-border lg:p-4">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className={cn("font-medium", done && "text-muted-foreground")}>{part.name}</p>
          <p className="font-mono text-sm tabular-nums text-muted-foreground" aria-live="polite">
            <span className={cn("text-foreground", done && "text-[var(--chart-2)]")}>{count}</span> / {part.goal}
            {unit}
          </p>
        </div>
        <Button
          variant="outline"
          className="h-11 min-w-12"
          aria-label={`Take ${part.step}${unit} off ${part.name}`}
          disabled={count === 0}
          onClick={() => onCount(partTap(part, count, -1))}
        >
          <Minus className="h-4 w-4" aria-hidden />
        </Button>
        <Button className="h-11 min-w-20" aria-label={`Add ${part.step}${unit} to ${part.name}`} onClick={() => onCount(partTap(part, count))}>
          <Plus className="h-4 w-4" aria-hidden />
          {part.step}
        </Button>
      </div>
      <div className="mt-2 h-1 overflow-hidden rounded-full bg-muted">
        <FillBar share={count / part.goal} className={done ? "bg-[var(--chart-2)]" : "bg-primary"} />
      </div>
    </li>
  );
}

// QuestSheet is one quest on one day: its amount to count up, its parts,
// or the one button that clears it.
export function QuestSheet({
  quest,
  date,
  onProgress,
  onParts,
  onEdit,
  onClose,
}: {
  quest: Quest;
  date: string;
  onProgress: (progress: number) => void;
  onParts: (counts: number[]) => void;
  onEdit: () => void;
  onClose: () => void;
}) {
  const { progress, goal } = dayOf(quest, date);
  const cleared = progress >= goal;
  const unit = quest.unit ? ` ${quest.unit}` : "";
  const guide = linkOf(quest.detail);
  const note = noteText(quest.detail);
  const parts = partsOf(quest);
  const counts = countsOn(quest, date);
  return (
    <BottomSheet
      open
      // A quest in parts lays its parts out as cards, two across, on a
      // desktop (coregateway#229); one tick or one count stays compact.
      wide={hasParts(quest) ? "desktop" : undefined}
      className={hasParts(quest) ? "lg:w-[min(760px,calc(100vw-4rem))]" : undefined}
      onOpenChange={(open) => !open && onClose()}
      title={quest.title}
      description={`Today's progress on ${quest.title}`}
      header={
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-xl font-semibold tracking-tight">{quest.title}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{note || daysText(quest.days)}</p>
            {guide && <Guide href={guide} />}
          </div>
          <Button variant="ghost" className="min-h-11" onClick={onEdit}>
            Edit
          </Button>
        </div>
      }
      footer={
        hasParts(quest) ? (
          <p className="text-center text-sm text-muted-foreground" aria-live="polite">
            {cleared ? "Every part done. Cleared for today." : `${progress} of ${goal} parts done`}
          </p>
        ) : isTick(quest) ? (
          <Button
            className="h-12 w-full text-base"
            variant={cleared ? "outline" : "default"}
            onClick={() => {
              onProgress(cleared ? 0 : 1);
              onClose();
            }}
          >
            {cleared ? "Not done yet" : "Mark done"}
          </Button>
        ) : (
          <div className="flex gap-2">
            <Button
              variant="outline"
              className="h-12 min-w-16"
              aria-label={`Take off ${quest.step}${unit}`}
              disabled={progress === 0}
              onClick={() => onProgress(Math.max(0, progress - quest.step))}
            >
              <Minus className="h-4 w-4" aria-hidden />
            </Button>
            <Button className="h-12 flex-1 text-base" onClick={() => onProgress(progress + quest.step)}>
              <Plus className="h-4 w-4" aria-hidden />
              {quest.step}
              {unit}
            </Button>
          </div>
        )
      }
    >
      {hasParts(quest) && (
        <ul className="divide-y divide-border lg:grid lg:grid-cols-2 lg:gap-3 lg:divide-y-0" aria-label={`Parts of ${quest.title}`}>
          {parts.map((p, i) => (
            <PartRow
              key={`${i}:${p.name}`}
              part={p}
              count={counts[i]}
              onCount={(n) => onParts(counts.map((c, j) => (j === i ? n : c)))}
            />
          ))}
        </ul>
      )}
      {!isTick(quest) && !hasParts(quest) && (
        <div className="pt-2 pb-1">
          <p className="font-mono text-5xl font-semibold tabular-nums tracking-tight">
            <Odometer value={progress} format={String} />
            <span className="text-xl text-muted-foreground">
              {" "}
              / {goal}
              {unit}
            </span>
          </p>
          <div className="mt-5 h-1 overflow-hidden rounded-full bg-muted">
            <FillBar share={progress / goal} className={cleared ? "bg-[var(--chart-2)]" : "bg-primary"} />
          </div>
          <p className="mt-3 min-h-5 text-sm text-muted-foreground" aria-live="polite">
            {cleared ? (progress > goal ? "Cleared, and then some." : "Cleared for today.") : ""}
          </p>
        </div>
      )}
    </BottomSheet>
  );
}
