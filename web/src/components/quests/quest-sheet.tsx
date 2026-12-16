import { Minus, Plus } from "lucide-react";
import { BottomSheet } from "@/components/budget/ledger/bottom-sheet";
import { Button } from "@/components/ui/button";
import { FillBar } from "@/components/ui/fill-bar";
import { Odometer } from "@/components/ui/odometer";
import { dayOf, daysText, isTick } from "@/lib/quests";
import type { Quest } from "@/types/quest";

// QuestSheet is one quest on one day: its amount to count up, or the one
// button that clears it.
export function QuestSheet({
  quest,
  date,
  onProgress,
  onEdit,
  onClose,
}: {
  quest: Quest;
  date: string;
  onProgress: (progress: number) => void;
  onEdit: () => void;
  onClose: () => void;
}) {
  const { progress, goal } = dayOf(quest, date);
  const cleared = progress >= goal;
  const unit = quest.unit ? ` ${quest.unit}` : "";
  return (
    <BottomSheet
      open
      onOpenChange={(open) => !open && onClose()}
      title={quest.title}
      description={`Today's progress on ${quest.title}`}
      header={
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-xl font-semibold tracking-tight">{quest.title}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{quest.detail || daysText(quest.days)}</p>
          </div>
          <Button variant="ghost" className="min-h-11" onClick={onEdit}>
            Edit
          </Button>
        </div>
      }
      footer={
        isTick(quest) ? (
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
      {!isTick(quest) && (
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
