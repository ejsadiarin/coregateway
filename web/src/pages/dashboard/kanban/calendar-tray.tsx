import { AlertCircle, CalendarArrowDown, GripVertical, Inbox } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { DueCard } from "@/lib/due-calendar";
import { formatDay } from "@/lib/kanban-schedule";
import { cn } from "@/lib/utils";
import type { KanbanBoard, KanbanCard } from "@/types/kanban";
import { StatusIcon } from "./kanban-ui";

// CalendarTray sits beside a calendar on a wide screen and makes its gaps
// actionable: what's overdue, to bring to today in one go or one at a time,
// and what has no date, to drag onto a day.
export function CalendarTray({
  overdue,
  undated,
  year,
  showBoard,
  onOpen,
  onToday,
  onAllToday,
}: {
  overdue: DueCard[];
  undated: { card: KanbanCard; board: Pick<KanbanBoard, "id" | "name"> }[];
  year: number;
  showBoard?: boolean;
  onOpen: (card: KanbanCard, boardId: string) => void;
  // Absent while cards can't be dated from here.
  onToday?: (card: KanbanCard) => void;
  onAllToday?: () => void;
}) {
  return (
    <aside aria-label="Overdue and undated" className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-5">
      <section aria-labelledby="tray-overdue">
        <header className="flex h-8 items-center gap-2">
          <AlertCircle className={cn("h-3.5 w-3.5", overdue.length ? "text-destructive" : "text-muted-foreground")} aria-hidden />
          <h3 id="tray-overdue" className="text-[13px] font-semibold">
            Overdue
          </h3>
          <span className="font-mono text-xs tabular-nums text-muted-foreground">{overdue.length}</span>
          {onAllToday && overdue.length > 1 && (
            <Button variant="ghost" className="ml-auto h-7 px-2 text-xs text-muted-foreground hover:text-foreground" onClick={onAllToday}>
              All to today
            </Button>
          )}
        </header>
        {overdue.length === 0 ? (
          <p className="py-2 text-xs text-muted-foreground">Nothing overdue.</p>
        ) : (
          <ul className="mt-1 grid gap-px">
            {overdue.map((c) => (
              <li key={c.card.id} className="group flex items-center gap-2 rounded-md pl-2 hover:bg-muted/40">
                <button
                  type="button"
                  onClick={() => onOpen(c.card, c.board.id)}
                  className="flex min-h-9 min-w-0 flex-1 items-center gap-2 text-left"
                >
                  <StatusIcon status={c.card.status} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px]">{c.card.title}</span>
                    <span className="block truncate font-mono text-[10px] text-destructive">
                      {formatDay(c.day, year)}
                      {showBoard && <span className="text-muted-foreground"> · {c.board.name}</span>}
                    </span>
                  </span>
                </button>
                {onToday && (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Move ${c.card.title} to today`}
                    title="Due today"
                    className="h-8 w-8 shrink-0 text-muted-foreground opacity-0 hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100"
                    onClick={() => onToday(c.card)}
                  >
                    <CalendarArrowDown className="h-4 w-4" aria-hidden />
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="tray-undated">
        <header className="flex h-8 items-center gap-2">
          <Inbox className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
          <h3 id="tray-undated" className="text-[13px] font-semibold">
            No date
          </h3>
          <span className="font-mono text-xs tabular-nums text-muted-foreground">{undated.length}</span>
        </header>
        {onToday && undated.length > 0 && (
          <p className="pb-1 text-[11px] text-muted-foreground">Drag one onto a day to give it a date.</p>
        )}
        {undated.length === 0 ? (
          <p className="py-2 text-xs text-muted-foreground">Every open card has a date.</p>
        ) : (
          <ul className="mt-1 grid max-h-[50vh] gap-px overflow-y-auto">
            {undated.map(({ card, board }) => (
              <li
                key={card.id}
                draggable={!!onToday}
                onDragStart={(e) => {
                  e.dataTransfer.setData("text/card", card.id);
                  e.dataTransfer.effectAllowed = "move";
                }}
                className={cn("group flex items-center gap-1 rounded-md hover:bg-muted/40", onToday && "cursor-grab active:cursor-grabbing")}
              >
                {onToday && <GripVertical className="h-3.5 w-3.5 shrink-0 text-muted-foreground/50 group-hover:text-muted-foreground" aria-hidden />}
                <button
                  type="button"
                  onClick={() => onOpen(card, board.id)}
                  className="flex min-h-9 min-w-0 flex-1 items-center gap-2 pr-2 text-left"
                >
                  <StatusIcon status={card.status} />
                  <span className="min-w-0 flex-1 truncate text-[13px]">{card.title}</span>
                  {showBoard && <span className="max-w-[40%] shrink-0 truncate text-[10px] text-muted-foreground">{board.name}</span>}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </aside>
  );
}
