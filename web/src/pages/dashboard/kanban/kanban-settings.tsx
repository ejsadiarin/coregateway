import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";

import { fetchKanbanBoards } from "@/lib/kanban";
import { cn } from "@/lib/utils";
import { useOutbox } from "@/contexts/outbox-context";
import {
  defaultBoardOf,
  readDefaultBoardCalendars,
  readOpenDefault,
  saveDefaultBoardCalendars,
  saveOpenDefault,
} from "./board-logic";
import { withQueuedBoards } from "./kanban-outbox";

// KanbanSettings is the Kanban section of the Settings page: whether going
// to Kanban opens the default board straight away, and whether the default
// board's Calendar view shows your calendars' events. Kept on this device
// (and carried by an export), so they work offline too.
export function KanbanSettings() {
  const [openDefault, setOpenDefault] = useState(readOpenDefault);
  const [calendars, setCalendars] = useState(readDefaultBoardCalendars);
  const outbox = useOutbox();
  const boardsQuery = useQuery({ queryKey: ["kanban", "boards"], queryFn: fetchKanbanBoards });
  const defaultBoard = defaultBoardOf(withQueuedBoards(boardsQuery.data, outbox.items));

  const noDefault = (
    <>
      No default board yet: star one on its board, or on{" "}
      <Link to="/dashboard/kanban" state={{ allBoards: true }} className="text-primary hover:underline">
        Boards
      </Link>
      .
    </>
  );

  return (
    <div className="flex flex-col gap-6">
      <SwitchRow
        id="open-default"
        label="Open the default board"
        on={openDefault}
        onToggle={() => {
          saveOpenDefault(!openDefault);
          setOpenDefault(!openDefault);
        }}
      >
        {defaultBoard ? (
          <>
            Kanban opens <span className="font-medium text-foreground">{defaultBoard.name}</span> instead of the list of
            boards. The Kanban breadcrumb still lists them all.
          </>
        ) : (
          noDefault
        )}
      </SwitchRow>
      <SwitchRow
        id="default-board-calendars"
        label="Show my calendars on the default board"
        on={calendars}
        onToggle={() => {
          saveDefaultBoardCalendars(!calendars);
          setCalendars(!calendars);
        }}
      >
        {defaultBoard ? (
          <>
            The Calendar view of <span className="font-medium text-foreground">{defaultBoard.name}</span> shows the events
            of your{" "}
            <Link to="/dashboard/settings#calendars" className="text-primary hover:underline">
              calendars
            </Link>{" "}
            beside its cards. Kanban's own Calendar always shows them.
          </>
        ) : (
          noDefault
        )}
      </SwitchRow>
    </div>
  );
}

// SwitchRow is one setting that is on or off: its label and what it
// does, and the switch.
export function SwitchRow({
  id,
  label,
  on,
  onToggle,
  disabled,
  children,
}: {
  id: string;
  label: string;
  on: boolean;
  onToggle: () => void;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        <p id={`${id}-label`} className="text-sm font-medium">
          {label}
        </p>
        <p id={`${id}-hint`} className="mt-1 max-w-[60ch] text-sm text-muted-foreground">
          {children}
        </p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-labelledby={`${id}-label`}
        aria-describedby={`${id}-hint`}
        onClick={onToggle}
        disabled={disabled}
        className="relative inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center disabled:opacity-50"
      >
        <span
          aria-hidden
          className={cn(
            "relative h-6 w-11 rounded-full border border-border transition-colors",
            on ? "bg-primary" : "bg-muted",
          )}
        >
          <span
            className={cn(
              "absolute top-0.5 left-0.5 h-[18px] w-[18px] rounded-full bg-background shadow transition-transform",
              on && "translate-x-5",
            )}
          />
        </span>
      </button>
    </div>
  );
}
