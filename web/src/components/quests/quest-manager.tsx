import { ArrowDown, ArrowUp, Plus } from "lucide-react";
import { BottomSheet } from "@/components/budget/ledger/bottom-sheet";
import { Button } from "@/components/ui/button";
import { EXTRAS, daysText, noteText, positionBetween } from "@/lib/quests";
import type { Quest, QuestFields } from "@/types/quest";

// QuestManager is every quest the owner has, whatever the day: their order,
// the archived ones, and more to add.
export function QuestManager({
  quests,
  onEdit,
  onNew,
  onMove,
  onClose,
}: {
  quests: Quest[];
  onEdit: (quest: Quest) => void;
  onNew: (start?: QuestFields) => void;
  onMove: (quest: Quest, position: number) => void;
  onClose: () => void;
}) {
  const active = quests.filter((q) => !q.archived_at);
  const archived = quests.filter((q) => q.archived_at);
  const extras = EXTRAS.filter((e) => !quests.some((q) => q.title === e.title));
  const move = (quest: Quest, index: number) => onMove(quest, positionBetween(active.filter((q) => q !== quest), index));
  return (
    <BottomSheet
      open
      onOpenChange={(open) => !open && onClose()}
      title="Your quests"
      header={<h2 className="text-lg font-semibold tracking-tight">Your quests</h2>}
      footer={
        <Button className="h-12 w-full text-base" onClick={() => onNew()}>
          <Plus className="h-4 w-4" aria-hidden /> New quest
        </Button>
      }
    >
      <ul className="divide-y divide-border">
        {active.map((q, i) => (
          <li key={q.id} className="flex items-center">
            <button type="button" className="min-w-0 flex-1 py-3 text-left" onClick={() => onEdit(q)}>
              <span className="block truncate font-medium">{q.title}</span>
              <span className="block text-[13px] text-muted-foreground">{daysText(q.days)}</span>
            </button>
            <Button variant="ghost" size="icon" className="size-11" disabled={i === 0} aria-label={`Move ${q.title} up`} onClick={() => move(q, i - 1)}>
              <ArrowUp className="h-4 w-4" aria-hidden />
            </Button>
            <Button variant="ghost" size="icon" className="size-11" disabled={i === active.length - 1} aria-label={`Move ${q.title} down`} onClick={() => move(q, i + 1)}>
              <ArrowDown className="h-4 w-4" aria-hidden />
            </Button>
          </li>
        ))}
      </ul>
      {extras.length > 0 && (
        <section>
          <h3 className="text-sm font-medium text-muted-foreground">Ideas for set days</h3>
          <ul className="mt-1 divide-y divide-border">
            {extras.map((e) => (
              <li key={e.title}>
                <button type="button" className="flex w-full items-center gap-3 py-3 text-left" onClick={() => onNew(e)}>
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">{e.title}</span>
                    <span className="block text-[13px] text-muted-foreground">
                      {daysText(e.days)}. {noteText(e.detail)}
                    </span>
                  </span>
                  <Plus className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {archived.length > 0 && (
        <section>
          <h3 className="text-sm font-medium text-muted-foreground">Archived</h3>
          <ul className="mt-1 divide-y divide-border">
            {archived.map((q) => (
              <li key={q.id}>
                <button type="button" className="w-full truncate py-3 text-left text-muted-foreground" onClick={() => onEdit(q)}>
                  {q.title}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </BottomSheet>
  );
}
