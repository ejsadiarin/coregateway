import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useOutbox } from "@/contexts/outbox-context";
import { useUserTimezone } from "@/hooks/use-user-timezone";
import { fetchKanbanBoard, fetchKanbanCards, fetchKanbanLabels } from "@/lib/kanban";
import { mondayOf } from "@/lib/weeks";
import { isPastWeek } from "@/lib/weeks";
import { CardEditor } from "./card-editor";
import { NewCardDialog } from "./new-card";
import { withQueuedBoard, withQueuedLabels } from "./kanban-outbox";
import { useKanbanQueue } from "./use-kanban-queue";

// A card to open, by its board and its id.
export type CardRef = { boardId: string; cardId: string };

// openingOf numbers each opening, so a card tapped again while it fades out
// opens afresh rather than finishing its way out.
const openings = new WeakMap<CardRef, number>();
let opened = 0;
const openingOf = (card: CardRef) => {
  if (!openings.has(card)) openings.set(card, ++opened);
  return openings.get(card)!;
};

// CardOpener opens a card in the card editor away from its board, as the
// Feed does with a card note (coregateway#160): the same board, labels and
// cards, through the same cache the board's page reads, so a change shows
// on both. It shows once the card is loaded. Each opening is a new CardRef.
export function CardOpener({ card, onClose, onSaved }: { card: CardRef | null; onClose: () => void; onSaved?: () => void }) {
  if (!card) return null;
  return <Opened key={openingOf(card)} target={card} onClose={onClose} onSaved={onSaved} />;
}

function Opened({ target, onClose, onSaved }: { target: CardRef; onClose: () => void; onSaved?: () => void }) {
  const { boardId } = target;
  // A subtask or parent opened from the card takes its place; trail holds
  // the cards it was opened from, which Back and closing go back to
  // (coregateway#186).
  const [trail, setTrail] = useState<string[]>([target.cardId]);
  const cardId = trail[trail.length - 1];
  const back = () => setTrail((t) => t.slice(0, -1));
  // New card over the open card, as a subtask of it.
  const [newSubtask, setNewSubtask] = useState<{ parentId: string; week?: string | null } | null>(null);
  const queryClient = useQueryClient();
  const outbox = useOutbox();
  const boardQuery = useQuery({ queryKey: ["kanban", "board", boardId], queryFn: () => fetchKanbanBoard(boardId) });
  const labelsQuery = useQuery({ queryKey: ["kanban", "board", boardId, "labels"], queryFn: () => fetchKanbanLabels(boardId) });
  // Every card of the board, a past week's and the Backlog's too.
  const cardsQuery = useQuery({ queryKey: ["kanban", "board", boardId, "cards"], queryFn: () => fetchKanbanCards(boardId) });
  const board = withQueuedBoard(boardQuery.data, outbox.items, boardId);
  const columns = board?.columns ?? [];
  const labels = withQueuedLabels(labelsQuery.data, outbox.items, boardId) ?? [];
  const tz = useUserTimezone().data?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  const queue = useKanbanQueue(boardId, columns);
  const card =
    columns.flatMap((c) => c.cards ?? []).find((k) => k.id === cardId) ??
    cardsQuery.data?.find((k) => k.id === cardId) ??
    null;
  const fromId = trail.length > 1 ? trail[trail.length - 2] : undefined;
  const fromCard = fromId
    ? (columns.flatMap((c) => c.cards ?? []).find((k) => k.id === fromId) ?? cardsQuery.data?.find((k) => k.id === fromId))
    : undefined;

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["kanban", "board", boardId] });
    void queryClient.invalidateQueries({ queryKey: ["kanban", "reminders"] });
    onSaved?.();
  };
  const move = useMutation({
    mutationFn: (columnId: string) => queue.moveCard(cardId, columnId, Number.MAX_SAFE_INTEGER),
    onSettled: refresh,
  });

  const currentWeek = board?.cadence === "weekly" ? mondayOf(new Date(), tz) : undefined;

  return (
    <>
      <CardEditor
        key={card ? card.id : "none"}
        boardId={boardId}
        boardName={board?.name}
        card={card}
        columns={columns}
        labels={labels}
        currentWeek={currentWeek}
        onClose={trail.length > 1 ? back : onClose}
        onSaved={refresh}
        onMove={(columnId) => move.mutate(columnId)}
        onOpenCard={(id) => setTrail((t) => [...t, id])}
        back={fromCard ? { title: fromCard.title, onBack: back } : undefined}
        onNewSubtask={(parent) =>
          setNewSubtask({
            parentId: parent.id,
            ...(currentWeek && {
              week: parent.week === undefined || isPastWeek(parent.week, currentWeek) ? currentWeek : parent.week,
            }),
          })
        }
      />
      <NewCardDialog
        boardId={boardId}
        boardName={board?.name}
        state={newSubtask}
        columns={columns}
        labels={labels}
        onClose={() => setNewSubtask(null)}
        onCreated={(_, keepOpen) => {
          if (!keepOpen) setNewSubtask(null);
          refresh();
        }}
      />
    </>
  );
}
