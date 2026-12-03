import { useEffect, useRef, useState } from "react";
import {
  MouseSensor,
  TouchSensor,
  pointerWithin,
  useSensor,
  useSensors,
  type Announcements,
  type DndContextProps,
  type DragEndEvent,
  type DragMoveEvent,
  type DragStartEvent,
  type UniqueIdentifier,
} from "@dnd-kit/core";

import type { KanbanColumn } from "@/types/kanban";
import type { Move } from "./board-logic";
import { dropIndex } from "./drop";

// Dragging cards between and within columns, shared by the Board view
// (columns side by side) and the List view (columns as stacked groups).

export type DropTarget = { columnId: string; index: number };

// clientY of the mouse press or first touch that started a drag.
function pointerY(event: Event): number {
  if ("touches" in event) return (event as TouchEvent).touches[0]?.clientY ?? 0;
  return (event as MouseEvent).clientY;
}

// useCardDrag turns drags into moves. Each column's drop area registers with
// register(columnId) and holds its cards as [data-card-id] elements, which
// are measured to find the slot under the pointer. Spread context onto the
// DndContext.
export function useCardDrag({
  columns,
  onMove,
  onDragStart,
}: {
  columns: KanbanColumn[];
  onMove: (move: Move) => void;
  onDragStart?: () => void;
}) {
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<DropTarget | null>(null);
  // The pointer's clientY during a drag. Tracked directly rather than as
  // start + dnd-kit's delta, which also counts any auto-scroll since the drag
  // began and so drifts from the viewport rects the drop slot is measured in.
  const dragPointerY = useRef(0);
  const areas = useRef(new Map<string, HTMLElement>());

  // Mouse drags start after 5px of movement, so a click still opens the
  // editor. Touch drags start after a short press-and-hold, so a swipe
  // still scrolls.
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
  );

  // Capture on window runs before dnd-kit's own move handling for the same
  // event, so the slot is computed from this move, not the last one.
  useEffect(() => {
    if (!draggingId) return;
    const onMouse = (e: MouseEvent) => {
      dragPointerY.current = e.clientY;
    };
    const onTouch = (e: TouchEvent) => {
      if (e.touches[0]) dragPointerY.current = e.touches[0].clientY;
    };
    window.addEventListener("mousemove", onMouse, { capture: true });
    window.addEventListener("touchmove", onTouch, { capture: true, passive: true });
    return () => {
      window.removeEventListener("mousemove", onMouse, { capture: true });
      window.removeEventListener("touchmove", onTouch, { capture: true });
    };
  }, [draggingId]);

  const endDrag = () => {
    setDraggingId(null);
    setDropTarget(null);
  };

  // The drop the pointer is over: the column under it, and the slot among
  // that column's cards with the dragged one left out (the index coreban's
  // move takes).
  const dropTargetOf = (e: DragMoveEvent | DragEndEvent): DropTarget | null => {
    if (!e.over) return null;
    const columnId = String(e.over.id);
    const mids = Array.from(areas.current.get(columnId)?.querySelectorAll<HTMLElement>("[data-card-id]") ?? [])
      .filter((el) => el.dataset.cardId !== e.active.id)
      .map((el) => {
        const r = el.getBoundingClientRect();
        return r.top + r.height / 2;
      });
    return { columnId, index: dropIndex(mids, dragPointerY.current) };
  };

  const cardTitle = (id: UniqueIdentifier) =>
    columns.flatMap((c) => c.cards ?? []).find((k) => k.id === id)?.title ?? "card";
  const columnName = (id: UniqueIdentifier) => columns.find((c) => c.id === id)?.name ?? "column";
  const announcements: Announcements = {
    onDragStart: ({ active }) => `Picked up ${cardTitle(active.id)}.`,
    onDragOver: ({ active, over }) =>
      over
        ? `${cardTitle(active.id)} is over ${columnName(over.id)}.`
        : `${cardTitle(active.id)} is not over a column.`,
    onDragEnd: ({ active, over }) =>
      over ? `Dropped ${cardTitle(active.id)} in ${columnName(over.id)}.` : `Dropped ${cardTitle(active.id)}.`,
    onDragCancel: ({ active }) => `Stopped moving ${cardTitle(active.id)}.`,
  };

  const context: DndContextProps = {
    sensors,
    collisionDetection: pointerWithin,
    onDragStart: (e: DragStartEvent) => {
      dragPointerY.current = pointerY(e.activatorEvent);
      onDragStart?.();
      setDraggingId(String(e.active.id));
    },
    onDragMove: (e: DragMoveEvent) => {
      const next = dropTargetOf(e);
      setDropTarget((t) => (t?.columnId === next?.columnId && t?.index === next?.index ? t : next));
    },
    onDragEnd: (e: DragEndEvent) => {
      const target = dropTargetOf(e);
      if (target) onMove({ cardId: String(e.active.id), ...target });
      endDrag();
    },
    onDragCancel: endDrag,
    accessibility: {
      announcements,
      screenReaderInstructions: {
        draggable: "Open the card to edit it. Alt + arrow keys move it between and within columns.",
      },
    },
  };

  return {
    context,
    draggingId,
    draggingCard: draggingId ? columns.flatMap((c) => c.cards ?? []).find((k) => k.id === draggingId) : undefined,
    // The slot the dragged card would take in this column, or null.
    dropIndexIn: (columnId: string) => (dropTarget?.columnId === columnId ? dropTarget.index : null),
    register: (columnId: string) => (el: HTMLElement | null) => {
      if (el) areas.current.set(columnId, el);
      else areas.current.delete(columnId);
    },
  };
}
