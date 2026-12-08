import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";

import { fetchKanbanBoards } from "@/lib/kanban";
import { cn } from "@/lib/utils";
import { useOutbox } from "@/contexts/outbox-context";
import { defaultBoardOf, readOpenDefault, saveOpenDefault } from "./board-logic";
import { withQueuedBoards } from "./kanban-outbox";

// KanbanSettings is the Kanban section of the Settings page: whether going
// to Kanban opens the default board straight away. Kept on this device, so
// it works offline too.
export function KanbanSettings() {
  const [on, setOn] = useState(readOpenDefault);
  const outbox = useOutbox();
  const boardsQuery = useQuery({ queryKey: ["kanban", "boards"], queryFn: fetchKanbanBoards });
  const defaultBoard = defaultBoardOf(withQueuedBoards(boardsQuery.data, outbox.items));

  const toggle = () => {
    saveOpenDefault(!on);
    setOn(!on);
  };

  return (
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        <p id="open-default-label" className="text-sm font-medium">
          Open the default board
        </p>
        <p id="open-default-hint" className="mt-1 max-w-[60ch] text-sm text-muted-foreground">
          {defaultBoard ? (
            <>
              Kanban opens <span className="font-medium text-foreground">{defaultBoard.name}</span> instead of the list
              of boards. The Kanban breadcrumb still lists them all.
            </>
          ) : (
            <>
              No default board yet: star one on its board, or on{" "}
              <Link to="/dashboard/kanban" state={{ allBoards: true }} className="text-primary hover:underline">
                Boards
              </Link>
              .
            </>
          )}
        </p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-labelledby="open-default-label"
        aria-describedby="open-default-hint"
        onClick={toggle}
        className="relative inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center"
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
