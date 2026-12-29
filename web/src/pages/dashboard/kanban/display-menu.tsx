import { CalendarRange, Columns3, ListTree, Rows3, SlidersHorizontal, Waypoints, type LucideIcon } from "lucide-react";

import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import type { ListGroup, View } from "./board-logic";

// A board's views, in the order they're offered.
export const views: { view: View; name: string; icon: LucideIcon }[] = [
  { view: "board", name: "Board", icon: Columns3 },
  { view: "list", name: "List", icon: Rows3 },
  { view: "graph", name: "Graph", icon: Waypoints },
  { view: "calendar", name: "Calendar", icon: CalendarRange },
];

// DisplayMenu is how the board is shown (coregateway#293), in one place: on
// a phone the view itself, then what that view can change.
export function DisplayMenu({
  view,
  onView,
  group,
  onGroup,
  subtasks,
  onSubtasks,
  allCards,
  onAllCards,
}: {
  view: View;
  onView: (v: View) => void;
  group: ListGroup;
  onGroup: (g: ListGroup) => void;
  subtasks: boolean;
  onSubtasks: (show: boolean) => void;
  // The Graph view's cards with no link too.
  allCards: boolean;
  onAllCards: (all: boolean) => void;
}) {
  const Current = views.find((v) => v.view === view)!.icon;
  const item = "min-h-11 gap-2 md:min-h-8";
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label="Display"
          title="Display"
          className={cn(
            "grid h-11 w-11 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:h-8 md:w-8",
            // The Calendar has nothing of its own to change here.
            view === "calendar" && "md:hidden",
          )}
        >
          <Current className="h-4 w-4 md:hidden" aria-hidden />
          <SlidersHorizontal className="hidden h-4 w-4 md:block" aria-hidden />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <div className="md:hidden">
          <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">View</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={view} onValueChange={(v) => onView(v as View)}>
            {views.map(({ view: v, name, icon: Icon }) => (
              <DropdownMenuRadioItem key={v} value={v} className={item}>
                <Icon className="h-4 w-4" aria-hidden />
                {name}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
          {view !== "calendar" && <DropdownMenuSeparator />}
        </div>
        {view === "list" && (
          <>
            <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Group by</DropdownMenuLabel>
            <DropdownMenuRadioGroup value={group} onValueChange={(g) => onGroup(g as ListGroup)}>
              <DropdownMenuRadioItem value="status" className={item}>
                <Columns3 className="h-4 w-4" aria-hidden />
                Status
              </DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="when" className={item}>
                <CalendarRange className="h-4 w-4" aria-hidden />
                Date
              </DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
            <DropdownMenuSeparator />
          </>
        )}
        {(view === "list" || view === "board") && (
          <DropdownMenuCheckboxItem className={item} checked={subtasks} onCheckedChange={(on) => onSubtasks(on === true)}>
            <ListTree className="h-4 w-4" aria-hidden />
            Show subtasks
          </DropdownMenuCheckboxItem>
        )}
        {view === "graph" && (
          <DropdownMenuCheckboxItem className={item} checked={allCards} onCheckedChange={(on) => onAllCards(on === true)}>
            <Rows3 className="h-4 w-4" aria-hidden />
            Cards with no link too
          </DropdownMenuCheckboxItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
