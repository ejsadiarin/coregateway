import { Suspense, useState } from "react";
import { CalendarDays, KanbanSquare } from "lucide-react";

import { cn } from "@/lib/utils";
import { lazyPart } from "@/lib/lazy-page";

// They bring dragging and the card preview's markdown with them, and sit
// below the fold on a phone: Home shows first, then these.
const DefaultBoardCard = lazyPart(() =>
  import("./default-board-card").then((m) => ({ default: m.DefaultBoardCard })),
);
const CalendarCard = lazyPart(() => import("./calendar-card").then((m) => ({ default: m.CalendarCard })));

// Home shows the default board or the Calendar in one place, switched
// between, so neither pushes the rest of Home down (coregateway#158).
type Shown = "board" | "calendar";
const shownKey = "home-shows";

function readShown(): Shown {
  try {
    return localStorage.getItem(shownKey) === "calendar" ? "calendar" : "board";
  } catch {
    return "board";
  }
}

export function BoardOrCalendar() {
  const [shown, setShown] = useState<Shown>(readShown);
  const show = (s: Shown) => {
    setShown(s);
    try {
      localStorage.setItem(shownKey, s);
    } catch {
      // A private window may refuse storage; the switch still works.
    }
  };
  const options = [
    { value: "board", label: "Board", icon: KanbanSquare },
    { value: "calendar", label: "Calendar", icon: CalendarDays },
  ] as const;
  return (
    <section aria-label="Board or Calendar" className="space-y-2">
      <div role="group" aria-label="Show on Home" className="inline-flex rounded-md border border-border p-0.5">
        {options.map(({ value, label, icon: Icon }) => (
          <button
            key={value}
            type="button"
            aria-pressed={shown === value}
            onClick={() => show(value)}
            className={cn(
              "flex min-h-10 items-center gap-1.5 rounded px-3 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground md:min-h-8",
              shown === value && "bg-muted text-foreground",
            )}
          >
            <Icon className="h-3.5 w-3.5" aria-hidden />
            {label}
          </button>
        ))}
      </div>
      <Suspense fallback={<div className="h-80 animate-pulse rounded-xl border border-border bg-card/40" />}>
        {shown === "board" ? <DefaultBoardCard /> : <CalendarCard />}
      </Suspense>
    </section>
  );
}
