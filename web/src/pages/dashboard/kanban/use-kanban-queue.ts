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
  transferKanbanCard,
  editKanbanColumn,
  moveKanbanCard,
  moveKanbanColumn,
  renameKanbanBoard,
  editKanbanLabel,
  setKanbanBoardCadence,
  setKanbanBoardDefault,
  setKanbanCardBlocker,
  setKanbanCardLabel,
  type FeedNote,
} from "@/lib/kanban";
import type { OutboxItem } from "@/lib/outbox";
import { editKanbanWeek, type KanbanWeekEdit } from "@/lib/kanban-weeks";
import { enqueueChecked } from "@/lib/outbox-check";
import { nextSeq } from "@/lib/outbox-notes";
import { newId } from "@/lib/new-id";
import type {
  KanbanBoard,
  KanbanCadence,
  KanbanCard,
  KanbanCardEdit,
  KanbanColumn,
  KanbanColumnEdit,
  KanbanLabel,
  KanbanLabelEdit,
} from "@/types/kanban";
import {
  kanbanBoardCadenceItem,
  kanbanBoardDefaultItem,
  kanbanBoardCreateItem,
  kanbanBoardDeleteItem,
  kanbanBoardTitleItem,
  kanbanCardBlockerItem,
  kanbanCardCreateItem,
  kanbanCardDeleteItem,
  kanbanCardEditItem,
  kanbanCardLabelItem,
  kanbanCardMoveItem,
  kanbanCardTransferItem,
  kanbanColumnCreateItem,
  kanbanColumnDeleteItem,
  kanbanColumnEditItem,
  kanbanColumnMoveItem,
  kanbanLabelCreateItem,
  kanbanLabelDeleteItem,
  kanbanLabelEditItem,
  kanbanWeekEditItem,
  newKanbanBoard,
} from "./kanban-outbox";

// The kanban writes, through the Outbox when this account can queue and
// straight to coreban otherwise (a demo guest). A queued write shows through
// withQueuedBoard's replay, so the caller keeps its optimistic view without
// touching the cache (coregateway#97).

const now = () => new Date();

export function useKanbanQueue(boardId: string, columns: KanbanColumn[]) {
  const { user } = useAuth();
  const outbox = useOutbox();
  const account = user?.id;
  const enabled = outbox.enabled && !!account;
  const send = (item: OutboxItem) => enqueueChecked(item, outbox);

  return {
    enabled,
    // createCard makes a card; on a weekly board, week plans it (null: the
    // Backlog, absent: the current week, or a subtask's parent's). parent
    // makes it a subtask of that card (coreban#72).
    async createCard(
      columnId: string,
      title: string,
      note?: FeedNote,
      week?: string | null,
      parent?: KanbanCard,
    ): Promise<KanbanCard> {
      if (!enabled) return createKanbanCard(boardId, columnId, title, note, week, parent?.id);
      const column = columns.find((c) => c.id === columnId);
      const id = newId();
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
        blocked_by: [],
        blocks: [],
        ...(week !== undefined && { week, weeks: week ? [week] : [] }),
        ...(parent && { parent_id: parent.id, parent: { id: parent.id, title: parent.title } }),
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
        ...(edit.week !== undefined && { week: edit.week }),
        ...(edit.parent_id !== undefined && { parent_id: edit.parent_id }),
        updated_at: made.toISOString(),
      };
      await send(
        kanbanCardEditItem({ account: account!, boardId, card: updated, edit, now: made, seq: nextSeq() }),
      );
      return updated;
    },

    // transferCard moves the card, with its subtasks, to another board
    // (coreban#74).
    async transferCard(card: KanbanCard, target: string): Promise<void> {
      if (!enabled) {
        await transferKanbanCard(boardId, card.id, target);
        return;
      }
      await send(
        kanbanCardTransferItem({ account: account!, boardId, card, target, now: now(), seq: nextSeq() }),
      );
    },

    async moveCard(cardId: string, columnId: string, index: number): Promise<KanbanCard | void> {
      if (!enabled) return moveKanbanCard(boardId, cardId, columnId, index);
      await send(
        kanbanCardMoveItem({ account: account!, boardId, cardId, columnId, index, now: now(), seq: nextSeq() }),
      );
    },

    async setCadence(cadence: KanbanCadence): Promise<void> {
      if (!enabled) {
        await setKanbanBoardCadence(boardId, cadence);
        return;
      }
      await send(kanbanBoardCadenceItem({ account: account!, boardId, cadence, now: now(), seq: nextSeq() }));
    },

    // setDefault makes the board the owner's default (on), or clears it.
    async setDefault(on: boolean): Promise<void> {
      if (!enabled) {
        await setKanbanBoardDefault(boardId, on);
        return;
      }
      await send(kanbanBoardDefaultItem({ account: account!, boardId, on, now: now(), seq: nextSeq() }));
    },

    // editWeek sets or clears a week's goal or retro note.
    async editWeek(week: string, edit: KanbanWeekEdit): Promise<void> {
      if (!enabled) {
        await editKanbanWeek(boardId, week, edit);
        return;
      }
      await send(kanbanWeekEditItem({ account: account!, boardId, week, edit, now: now(), seq: nextSeq() }));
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
        id: newId(),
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
      const label = { id: newId(), name };
      await send(
        kanbanLabelCreateItem({ account: account!, boardId, label, now: now(), seq: nextSeq() }),
      );
      return label;
    },

    async editLabel(label: KanbanLabel, edit: KanbanLabelEdit): Promise<KanbanLabel> {
      if (!enabled) return editKanbanLabel(boardId, label.id, edit);
      const updated = { ...label, ...edit };
      await send(
        kanbanLabelEditItem({ account: account!, boardId, label, edit, now: now(), seq: nextSeq() }),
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

    // setBlocker makes card wait for blocker (on), or no longer.
    async setBlocker(cardId: string, blocker: KanbanCard, on: boolean): Promise<void> {
      if (!enabled) return setKanbanCardBlocker(boardId, cardId, blocker.id, on);
      await send(
        kanbanCardBlockerItem({ account: account!, boardId, cardId, blocker, on, now: now(), seq: nextSeq() }),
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
        newId(),
        name,
        made,
        [newId(), newId(), newId()],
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
    // setDefault makes board id the owner's default (on), or clears it.
    async setDefault(id: string, on: boolean): Promise<void> {
      if (!enabled) {
        await setKanbanBoardDefault(id, on);
        return;
      }
      await send(kanbanBoardDefaultItem({ account: account!, boardId: id, on, now: now(), seq: nextSeq() }));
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

// useCardEdit edits a card on whichever board it is on: the Calendar's tray
// dates cards from every board at once. Its write goes through the Outbox
// as a board's would.
export function useCardEdit() {
  const { user } = useAuth();
  const outbox = useOutbox();
  const account = user?.id;
  const enabled = outbox.enabled && !!account;
  return async (card: KanbanCard, edit: Pick<KanbanCardEdit, "due">): Promise<void> => {
    if (!enabled) {
      await editKanbanCard(card.board_id, card.id, edit);
      return;
    }
    const made = now();
    const updated: KanbanCard = { ...card, ...(edit.due !== undefined && { due: edit.due }), updated_at: made.toISOString() };
    await enqueueChecked(
      kanbanCardEditItem({ account: account!, boardId: card.board_id, card: updated, edit, now: made, seq: nextSeq() }),
      outbox,
    );
  };
}
