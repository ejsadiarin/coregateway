import { useAuth } from "@/contexts/auth-context";
import { useOutbox } from "@/contexts/outbox-context";
import {
  addKanbanColumn,
  createKanbanBoard,
  createKanbanCard,
  createKanbanLabel,
  deleteKanbanBoard,
  deleteKanbanCard,
  deleteKanbanColumn,
  deleteKanbanLabel,
  editKanbanCard,
  editKanbanColumn,
  KanbanRequestError,
  moveKanbanCard,
  moveKanbanColumn,
  renameKanbanBoard,
  renameKanbanLabel,
  setKanbanCardLabel,
  type FeedNote,
} from "@/lib/kanban";
import type { OutboxItem } from "@/lib/outbox";
import { nextSeq } from "@/lib/outbox-notes";
import type {
  KanbanBoard,
  KanbanCard,
  KanbanCardEdit,
  KanbanColumn,
  KanbanColumnEdit,
  KanbanLabel,
} from "@/types/kanban";
import {
  kanbanBoardCreateItem,
  kanbanBoardDeleteItem,
  kanbanBoardTitleItem,
  kanbanCardCreateItem,
  kanbanCardDeleteItem,
  kanbanCardEditItem,
  kanbanCardLabelItem,
  kanbanCardMoveItem,
  kanbanColumnCreateItem,
  kanbanColumnDeleteItem,
  kanbanColumnEditItem,
  kanbanColumnMoveItem,
  kanbanLabelCreateItem,
  kanbanLabelDeleteItem,
  kanbanLabelEditItem,
  newKanbanBoard,
} from "./kanban-outbox";

// The kanban writes, through the Outbox when this account can queue and
// straight to coreban otherwise (a demo guest). A queued write shows through
// withQueuedBoard's replay, so the caller keeps its optimistic view without
// touching the cache (coregateway#97).

const now = () => new Date();

// enqueueChecked keeps an online refusal in front of the owner: a 400/409
// is discarded so the form can be fixed and saved again; a 404 stays in the
// queue as deleted on another device, with its content (ADR-0009).
type QueueIO = {
  enqueue(item: OutboxItem): Promise<void>;
  settled(key: string, ms: number): Promise<"sent" | "waiting" | OutboxItem>;
  discard(key: string): Promise<void>;
};

async function enqueueChecked(item: OutboxItem, io: QueueIO): Promise<void> {
  await io.enqueue(item);
  if (typeof navigator !== "undefined" && navigator.onLine === false) return;
  const answer = await io.settled(item.key, 8000);
  if (typeof answer !== "object" || answer.state !== "refused") return;
  if (answer.status !== 404) await io.discard(answer.key);
  throw new KanbanRequestError("saving", answer.status ?? 400, answer.reason ?? "");
}

export function useKanbanQueue(boardId: string, columns: KanbanColumn[]) {
  const { user } = useAuth();
  const outbox = useOutbox();
  const account = user?.id;
  const enabled = outbox.enabled && !!account;
  const send = (item: OutboxItem) => enqueueChecked(item, outbox);

  return {
    enabled,
    async createCard(columnId: string, title: string, note?: FeedNote): Promise<KanbanCard> {
      if (!enabled) return createKanbanCard(boardId, columnId, title, note);
      const column = columns.find((c) => c.id === columnId);
      const id = crypto.randomUUID();
      const made = now();
      const card: KanbanCard = {
        id,
        board_id: boardId,
        column_id: columnId,
        status: column?.status ?? "todo",
        title,
        description: "",
        labels: [],
        due: null,
        archived_at: null,
        created_at: made.toISOString(),
        updated_at: made.toISOString(),
      };
      await send(
        kanbanCardCreateItem({ account: account!, boardId, card, note, now: made, seq: nextSeq() }),
      );
      return card;
    },

    async editCard(card: KanbanCard, edit: KanbanCardEdit): Promise<KanbanCard> {
      if (!enabled) return editKanbanCard(boardId, card.id, edit);
      const made = now();
      const updated: KanbanCard = {
        ...card,
        ...(edit.title !== undefined && { title: edit.title }),
        ...(edit.description !== undefined && { description: edit.description }),
        ...(edit.due !== undefined && { due: edit.due }),
        ...(edit.archived !== undefined && { archived_at: edit.archived ? made.toISOString() : null }),
        updated_at: made.toISOString(),
      };
      await send(
        kanbanCardEditItem({ account: account!, boardId, card: updated, edit, now: made, seq: nextSeq() }),
      );
      return updated;
    },

    async moveCard(cardId: string, columnId: string, index: number): Promise<KanbanCard | void> {
      if (!enabled) return moveKanbanCard(boardId, cardId, columnId, index);
      await send(
        kanbanCardMoveItem({ account: account!, boardId, cardId, columnId, index, now: now(), seq: nextSeq() }),
      );
    },

    async deleteCard(cardId: string): Promise<void> {
      if (!enabled) return deleteKanbanCard(boardId, cardId);
      await send(
        kanbanCardDeleteItem({ account: account!, boardId, cardId, now: now(), seq: nextSeq() }),
      );
    },

    async addColumn(edit: Required<KanbanColumnEdit>): Promise<KanbanColumn> {
      if (!enabled) return addKanbanColumn(boardId, edit);
      const made = now();
      const column: KanbanColumn = {
        id: crypto.randomUUID(),
        name: edit.name,
        status: edit.status,
        position: Math.max(-1, ...columns.map((c) => c.position)) + 1,
        cards: [],
      };
      await send(
        kanbanColumnCreateItem({ account: account!, boardId, column, now: made, seq: nextSeq() }),
      );
      return column;
    },

    async editColumn(column: KanbanColumn, edit: KanbanColumnEdit): Promise<KanbanColumn> {
      if (!enabled) return editKanbanColumn(boardId, column.id, edit);
      const updated = { ...column, ...edit };
      await send(
        kanbanColumnEditItem({ account: account!, boardId, column: updated, edit, now: now(), seq: nextSeq() }),
      );
      return updated;
    },

    async moveColumn(columnId: string, index: number): Promise<KanbanColumn | void> {
      if (!enabled) return moveKanbanColumn(boardId, columnId, index);
      await send(
        kanbanColumnMoveItem({ account: account!, boardId, columnId, index, now: now(), seq: nextSeq() }),
      );
    },

    async deleteColumn(columnId: string): Promise<void> {
      if (!enabled) return deleteKanbanColumn(boardId, columnId);
      await send(
        kanbanColumnDeleteItem({ account: account!, boardId, columnId, now: now(), seq: nextSeq() }),
      );
    },

    async createLabel(name: string): Promise<KanbanLabel> {
      if (!enabled) return createKanbanLabel(boardId, name);
      const label = { id: crypto.randomUUID(), name };
      await send(
        kanbanLabelCreateItem({ account: account!, boardId, label, now: now(), seq: nextSeq() }),
      );
      return label;
    },

    async renameLabel(label: KanbanLabel, name: string): Promise<KanbanLabel> {
      if (!enabled) return renameKanbanLabel(boardId, label.id, name);
      const updated = { ...label, name };
      await send(
        kanbanLabelEditItem({ account: account!, boardId, label, name, now: now(), seq: nextSeq() }),
      );
      return updated;
    },

    async deleteLabel(labelId: string): Promise<void> {
      if (!enabled) return deleteKanbanLabel(boardId, labelId);
      await send(
        kanbanLabelDeleteItem({ account: account!, boardId, labelId, now: now(), seq: nextSeq() }),
      );
    },

    async setCardLabel(card: KanbanCard, label: KanbanLabel, on: boolean): Promise<void> {
      if (!enabled) return setKanbanCardLabel(boardId, card.id, label.id, on);
      await send(
        kanbanCardLabelItem({ account: account!, boardId, cardId: card.id, label, on, now: now(), seq: nextSeq() }),
      );
    },
  };
}

// The boards page's creates, renames and deletes.
export function useKanbanBoardsQueue() {
  const { user } = useAuth();
  const outbox = useOutbox();
  const account = user?.id;
  const enabled = outbox.enabled && !!account;
  const send = (item: OutboxItem) => enqueueChecked(item, outbox);

  return {
    enabled,
    async create(name: string): Promise<KanbanBoard> {
      if (!enabled) return createKanbanBoard(name);
      const made = now();
      const board = newKanbanBoard(
        crypto.randomUUID(),
        name,
        made,
        [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()],
      );
      await send(kanbanBoardCreateItem({ account: account!, board, now: made, seq: nextSeq() }));
      return board;
    },
    async rename(id: string, name: string): Promise<void> {
      if (!enabled) {
        await renameKanbanBoard(id, name);
        return;
      }
      await send(
        kanbanBoardTitleItem({ account: account!, boardId: id, name, now: now(), seq: nextSeq() }),
      );
    },
    async remove(id: string): Promise<void> {
      const create = outbox.items.find((i) => i.kind === "kanban-board" && i.id === id);
      if (create) {
        await outbox.discard(create.key);
        return;
      }
      if (!enabled) {
        await deleteKanbanBoard(id);
        return;
      }
      await send(kanbanBoardDeleteItem({ account: account!, boardId: id, now: now(), seq: nextSeq() }));
    },
  };
}
