import { useContext } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { EntrySheet } from "@/components/budget/ledger/entry-sheet";
import { useBackCloses } from "@/hooks/use-back-closes";
import { homeKeys } from "@/hooks/use-home";
import { CardDialog } from "@/pages/dashboard/feed/record-dialogs";
import { AddingContext } from "./adding";

// AddSheets is what the bar's + opens: Money's own sheet (an expense, or an
// income by its switch), or the
// New card composer as the Feed has it, which picks the board.
export function AddSheets() {
  const { adding, done } = useContext(AddingContext);
  const queryClient = useQueryClient();
  // Money's sheet closes on Back by itself (BottomSheet).
  useBackCloses(adding === "card", done);
  const saved = () => {
    void queryClient.invalidateQueries({ queryKey: ["kanban"] });
    void queryClient.invalidateQueries({ queryKey: homeKeys.dueToday() });
    done();
  };
  return (
    <>
      <EntrySheet kind="expense" target={adding === "money" ? { mode: "new" } : null} onClose={done} />
      <CardDialog state={adding === "card" ? { text: "", note: "new" } : null} onClose={done} onSaved={saved} />
    </>
  );
}
