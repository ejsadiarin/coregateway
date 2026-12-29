import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ArrowUpRight, CornerLeftUp, Unlink, Waypoints, X } from "lucide-react";

import { fetchKanbanCards, kanbanErrorText } from "@/lib/kanban";
import { statusLabel } from "@/lib/kanban-columns";
import { cn } from "@/lib/utils";
import type { KanbanCard, KanbanColumn, KanbanLinkedCard } from "@/types/kanban";
import { waitsFor } from "./board-logic";
import { PickList, PickRow, PropButton, PropPopover, type PropLayout } from "./card-props";
import { BlockedIcon, StatusIcon } from "./kanban-ui";
import { byStatus, parentOptions } from "./subtask-logic";
import { useKanbanQueue } from "./use-kanban-queue";

// useBoardCards is every unarchived card of the board, every week's and the
// Backlog's on a weekly board, for picking a card to link: the same cache
// the board's Calendar and Graph views read.
export function useBoardCards(boardId: string) {
  return useQuery({
    queryKey: ["kanban", "board", boardId, "cards"],
    queryFn: () => fetchKanbanCards(boardId),
    enabled: boardId !== "",
  });
}

export const cardItems = (cards: KanbanCard[], on?: (k: KanbanCard) => boolean) =>
  cards.map((k) => ({ id: k.id, label: k.title, icon: <StatusIcon status={k.status} />, on: on?.(k) }));

// ParentProp is the card a subtask sits under (coreban#72): a way to it and
// out from under it, or a pick of the board's cards to put it under: any
// but its own subtasks, which would be a cycle (coreban#73).
export function ParentProp({
  boardId,
  card,
  columns,
  layout,
  onOpenCard,
  onSaved,
}: {
  boardId: string;
  card: KanbanCard;
  columns: KanbanColumn[];
  layout: PropLayout;
  onOpenCard?: (id: string) => void;
  onSaved: () => void;
}) {
  const queue = useKanbanQueue(boardId, columns);
  const cards = useBoardCards(boardId);
  const [error, setError] = useState("");
  const link = useMutation({
    mutationFn: (parent: string | null) => queue.editCard(card, { parent_id: parent }),
    onMutate: () => setError(""),
    onSuccess: onSaved,
    onError: (err) => setError(kanbanErrorText(err, "Couldn't change this card's parent")),
  });
  const parent = card.parent_id ? (card.parent ?? { id: card.parent_id, title: "" }) : null;
  return (
    <>
      <PropPopover
        label="Parent"
        className="w-72"
        trigger={
          <PropButton
            icon={<CornerLeftUp />}
            label={parent ? `Parent: ${parent.title}` : "Parent"}
            value={parent ? parent.title || "Parent card" : undefined}
            layout={layout}
            hotkey="P"
            disabled={link.isPending}
          />
        }
      >
        {(close) => (
          <>
            {parent && (
              <div className="mb-1 border-b border-border pb-1">
                {onOpenCard && (
                  <PickRow icon={<ArrowUpRight />} onClick={() => onOpenCard(parent.id)}>
                    Open the parent
                  </PickRow>
                )}
                <PickRow
                  icon={<Unlink />}
                  onClick={() => {
                    close();
                    link.mutate(null);
                  }}
                >
                  Remove from parent
                </PickRow>
              </div>
            )}
            <PickList
              label="Subtask of"
              items={cardItems(parentOptions(card, cards.data ?? []))}
              loading={cards.isLoading}
              empty="No other card on this board can be its parent."
              onPick={(id) => {
                close();
                link.mutate(id);
              }}
            />
          </>
        )}
      </PropPopover>
      {error && <p className="w-full px-2 text-xs text-destructive">{error}</p>}
    </>
  );
}

type Side = "blocked_by" | "blocks";
const sideName: Record<Side, string> = { blocked_by: "Blocked by", blocks: "Blocks" };

// DependenciesPicker picks the cards one waits for, or those that wait for
// it. A card that would close a circle isn't offered.
export function DependenciesPicker({
  cards,
  loading,
  cardId,
  blockedBy,
  blocks,
  onSet,
}: {
  cards: KanbanCard[];
  loading?: boolean;
  // Absent for a card not made yet, which can only be blocked.
  cardId?: string;
  blockedBy: string[];
  blocks?: string[];
  onSet: (side: Side, card: KanbanCard, on: boolean) => void;
}) {
  const [side, setSide] = useState<Side>("blocked_by");
  const linked = side === "blocked_by" ? blockedBy : (blocks ?? []);
  const options = byStatus(
    cards.filter((k) => {
      if (k.id === cardId) return false;
      if (linked.includes(k.id) || !cardId) return true;
      return side === "blocked_by" ? !waitsFor(k.id, cardId, cards) : !waitsFor(cardId, k.id, cards);
    }),
  );
  return (
    <>
      {blocks && (
        <div role="group" aria-label="Direction" className="mb-1 grid grid-cols-2 gap-0.5 rounded-md bg-muted/50 p-0.5">
          {(["blocked_by", "blocks"] as const).map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={side === s}
              onClick={() => setSide(s)}
              className={cn(
                "min-h-9 rounded text-xs text-muted-foreground hover:text-foreground md:min-h-7",
                side === s && "bg-popover text-foreground shadow-sm",
              )}
            >
              {sideName[s]}
            </button>
          ))}
        </div>
      )}
      <PickList
        key={side}
        label={side === "blocked_by" ? "Waits for" : "Holds up"}
        items={cardItems(options, (k) => linked.includes(k.id))}
        loading={loading}
        empty="No other card on this board."
        onPick={(id) => onSet(side, cards.find((k) => k.id === id)!, !linked.includes(id))}
      />
    </>
  );
}

// useCardLinks changes a card's dependencies.
export function useCardLinks(boardId: string, card: KanbanCard | null, columns: KanbanColumn[], onSaved: () => void) {
  const queue = useKanbanQueue(boardId, columns);
  const [error, setError] = useState("");
  const set = useMutation({
    mutationFn: ({ side, other, on }: { side: Side; other: KanbanCard; on: boolean }) =>
      side === "blocked_by" ? queue.setBlocker(card!.id, other, on) : queue.setBlocker(other.id, card!, on),
    onMutate: () => setError(""),
    onSettled: onSaved,
    onError: (err) => setError(kanbanErrorText(err, "Couldn't link these cards")),
  });
  return { set: (side: Side, other: KanbanCard, on: boolean) => set.mutate({ side, other, on }), error };
}

export function DependenciesProp({
  boardId,
  card,
  layout,
  links,
}: {
  boardId: string;
  card: KanbanCard;
  layout: PropLayout;
  links: ReturnType<typeof useCardLinks>;
}) {
  const cards = useBoardCards(boardId);
  const blockedBy = card.blocked_by ?? [];
  const blocks = card.blocks ?? [];
  const value = [blockedBy.length && `Blocked by ${blockedBy.length}`, blocks.length && `Blocks ${blocks.length}`]
    .filter(Boolean)
    .join(" · ");
  return (
    <PropPopover
      label="Dependencies"
      className="w-72"
      trigger={
        <PropButton
          icon={<Waypoints />}
          label={value ? `Dependencies: ${value}` : "Dependencies"}
          value={value || undefined}
          layout={layout}
          hotkey="B"
        />
      }
    >
      {() => (
        <DependenciesPicker
          cards={cards.data ?? []}
          loading={cards.isLoading}
          cardId={card.id}
          blockedBy={blockedBy.map((b) => b.id)}
          blocks={blocks.map((b) => b.id)}
          onSet={links.set}
        />
      )}
    </PropPopover>
  );
}

// CardDependencies lists the cards one waits for and those that wait for it,
// each a way to that card. It shows only once there are any.
export function CardDependencies({
  card,
  links,
  onOpenCard,
}: {
  card: KanbanCard;
  links: ReturnType<typeof useCardLinks>;
  onOpenCard?: (id: string) => void;
}) {
  const sides = (["blocked_by", "blocks"] as const).filter((s) => (card[s]?.length ?? 0) > 0);
  if (sides.length === 0 && !links.error) return null;
  // Enough of a card to unlink: only its id and title are read.
  const asCard = (l: KanbanLinkedCard): KanbanCard => ({ ...card, id: l.id, title: l.title, status: l.status, archived_at: null });
  return (
    <section aria-label="Dependencies" className="grid grid-cols-[minmax(0,1fr)] gap-3">
      {sides.map((s) => (
        <div key={s}>
          <h3 className="mb-0.5 text-xs text-muted-foreground">{sideName[s]}</h3>
          <ul aria-label={sideName[s]}>
            {card[s]!.map((l) => {
              const settled = l.status === "done" || l.archived;
              return (
                <li key={l.id} className="group -mx-2 flex items-center rounded-md hover:bg-muted/50">
                  <button
                    type="button"
                    disabled={!onOpenCard}
                    onClick={() => onOpenCard?.(l.id)}
                    title={`${statusLabel[l.status]}: open this card`}
                    className="flex min-h-11 min-w-0 flex-1 items-center gap-2.5 px-2 text-left text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:min-h-8 md:text-[13px]"
                  >
                    <StatusIcon status={l.status} />
                    <span className={cn("min-w-0 truncate", settled && "text-muted-foreground")}>{l.title}</span>
                    {l.archived && <span className="shrink-0 text-xs text-muted-foreground">Archived</span>}
                    {s === "blocked_by" && !settled && card.status !== "done" && <BlockedIcon className="shrink-0 text-destructive" />}
                  </button>
                  <button
                    type="button"
                    aria-label={`Unlink ${l.title}`}
                    title="Unlink"
                    onClick={() => links.set(s, asCard(l), false)}
                    className="grid h-11 w-11 shrink-0 place-items-center rounded-md text-muted-foreground hover:text-foreground focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:h-8 md:w-8 md:opacity-0 md:group-hover:opacity-100"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden />
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      {links.error && (
        <p role="alert" className="text-xs text-destructive">
          {links.error}
        </p>
      )}
    </section>
  );
}
