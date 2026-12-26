import { ArchiveRestore, ArrowDown, ArrowUp, Plus } from "lucide-react";
import { BottomSheet } from "@/components/budget/ledger/bottom-sheet";
import { Button } from "@/components/ui/button";
import { useToday } from "@/hooks/use-today";
import { weekdayOf } from "@/lib/daily";
import { EXTRAS, areaLabel, daysText, noteText, positionBetween } from "@/lib/quests";
import { cn } from "@/lib/utils";
import type { Quest, QuestFields } from "@/types/quest";
import { AreaIcon } from "./area-icon";

const WEEK = ["M", "T", "W", "T", "F", "S", "S"];

// Week is the days a quest comes round, Monday first, today's ringed.
function Week({ days, today, className }: { days: number[]; today: number; className?: string }) {
  return (
    <span className={cn("grid grid-cols-7", className)} aria-hidden>
      {WEEK.map((_, i) => (
        <span key={i} className={cn("grid h-7 place-items-center", i + 1 === today && "rounded-full bg-foreground/[0.07]")}>
          <span className={cn("rounded-full", days.includes(i + 1) ? "size-2 bg-primary" : "size-1 bg-muted-foreground/35")} />
        </span>
      ))}
    </span>
  );
}

// QuestManager is every quest the owner has, whatever the day: their order,
// the archived ones, and more to add. On a desktop it lies across, the
// quests as a week and the ideas beside them (coregateway#255).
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
  const today = weekdayOf(useToday());
  const active = quests.filter((q) => !q.archived_at);
  const archived = quests.filter((q) => q.archived_at);
  const extras = EXTRAS.filter((e) => !quests.some((q) => q.title === e.title));
  const aside = extras.length > 0 || archived.length > 0;
  const move = (quest: Quest, index: number) => onMove(quest, positionBetween(active.filter((q) => q !== quest), index));
  return (
    <BottomSheet
      open
      wide={aside ? "desktop" : undefined}
      className={cn("md:w-[min(680px,calc(100vw-3rem))]", aside && "lg:w-[min(1080px,calc(100vw-4rem))]")}
      onOpenChange={(open) => !open && onClose()}
      title="Your quests"
      header={
        <div className="flex items-baseline gap-3">
          <h2 className="text-lg font-semibold tracking-tight lg:text-2xl">Your quests</h2>
          {active.length > 0 && <p className="text-sm text-muted-foreground">{active.length} going</p>}
        </div>
      }
      footer={
        <Button className="h-12 w-full text-base" onClick={() => onNew()}>
          <Plus className="h-4 w-4" aria-hidden /> New quest
        </Button>
      }
    >
      <div className={cn("flex flex-col gap-6", aside && "lg:grid lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:items-start lg:gap-10")}>
        <section aria-label="Going now" className="min-w-0">
          {/* The week's letters, over the days of every row under them. */}
          <div className="hidden items-center pb-1 text-xs text-muted-foreground md:flex" aria-hidden>
            <span className="flex-1">Quest</span>
            <span className="grid w-49 grid-cols-7">
              {WEEK.map((d, i) => (
                <span key={i} className={cn("text-center", i + 1 === today && "font-semibold text-foreground")}>
                  {d}
                </span>
              ))}
            </span>
            {/* As wide as the arrows, which are smaller with a mouse. */}
            {[0, 1].map((i) => (
              <Button key={i} variant="ghost" size="icon" className="invisible -my-4 size-11" tabIndex={-1} />
            ))}
          </div>
          {active.length === 0 && <p className="py-3 text-muted-foreground">None going. Add one, or start from an idea.</p>}
          <ul className="divide-y divide-border md:border-t md:border-border">
            {active.map((q, i) => (
              <li key={q.id} className="flex items-center">
                <button
                  type="button"
                  className="-ml-2 flex min-w-0 flex-1 items-center gap-3 rounded-xl py-3 pl-2 text-left transition-colors outline-none hover:bg-foreground/[0.04] focus-visible:ring-2 focus-visible:ring-ring"
                  onClick={() => onEdit(q)}
                >
                  <AreaIcon area={q.area} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{q.title}</span>
                    <span className="block truncate text-[13px] text-muted-foreground">
                      {areaLabel(q.area)} · {daysText(q.days)}
                    </span>
                  </span>
                  <Week days={q.days} today={today} className="hidden w-49 shrink-0 md:grid" />
                </button>
                <Button variant="ghost" size="icon" className="size-11 text-muted-foreground" disabled={i === 0} aria-label={`Move ${q.title} up`} onClick={() => move(q, i - 1)}>
                  <ArrowUp className="h-4 w-4" aria-hidden />
                </Button>
                <Button variant="ghost" size="icon" className="size-11 text-muted-foreground" disabled={i === active.length - 1} aria-label={`Move ${q.title} down`} onClick={() => move(q, i + 1)}>
                  <ArrowDown className="h-4 w-4" aria-hidden />
                </Button>
              </li>
            ))}
          </ul>
        </section>

        {aside && (
          <div className="flex min-w-0 flex-col gap-6">
            {extras.length > 0 && (
              <section aria-label="Ideas">
                <h3 className="text-sm font-medium">Ideas to add</h3>
                <ul className="mt-2.5 grid gap-2 md:grid-cols-2 lg:grid-cols-1">
                  {extras.map((e) => (
                    <li key={e.title}>
                      <button
                        type="button"
                        className="group flex size-full items-center gap-3 rounded-2xl border border-border p-3 text-left transition-colors outline-none hover:border-primary/50 hover:bg-primary/5 focus-visible:ring-2 focus-visible:ring-ring"
                        onClick={() => onNew(e)}
                      >
                        <AreaIcon area={e.area} className="bg-muted text-muted-foreground transition-colors group-hover:bg-primary/10 group-hover:text-primary" />
                        <span className="min-w-0 flex-1">
                          <span className="block font-medium leading-snug">{e.title}</span>
                          <span className="block text-[13px] leading-snug text-muted-foreground">{noteText(e.detail)}</span>
                          <span className="mt-0.5 block text-xs text-muted-foreground">{daysText(e.days)}</span>
                        </span>
                        <Plus className="size-4 shrink-0 text-muted-foreground transition-colors group-hover:text-primary" aria-hidden />
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {archived.length > 0 && (
              <section aria-label="Archived">
                <h3 className="text-sm font-medium">Archived</h3>
                <ul className="mt-2.5 flex flex-wrap gap-2">
                  {archived.map((q) => (
                    <li key={q.id} className="max-w-full">
                      <button
                        type="button"
                        className="flex min-h-11 max-w-full items-center gap-2 rounded-full border border-border px-3.5 text-sm text-muted-foreground transition-colors outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring md:min-h-9"
                        onClick={() => onEdit(q)}
                      >
                        <ArchiveRestore className="size-3.5 shrink-0" aria-hidden />
                        <span className="truncate">{q.title}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        )}
      </div>
    </BottomSheet>
  );
}
