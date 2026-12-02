import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BellPlus } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useOutbox } from "@/contexts/outbox-context";
import { fetchKanbanReminders, kanbanErrorText, remindersKey } from "@/lib/kanban";
import { missingWeekReminders } from "@/lib/kanban-weeks";
import { weekdayNames } from "@/lib/kanban-schedule";
import { withQueuedReminders } from "./reminders-outbox";
import { useRemindersQueue } from "./use-reminders-queue";

// WeekRemindersOffer offers, right after a board switches to weekly, the
// two ordinary recurring reminders that go with it: plan the week on Monday
// morning, review it on Sunday evening. Ones the owner already has are left
// out, and with both there it offers nothing.
export function WeekRemindersOffer({
  boardName,
  open,
  onClose,
}: {
  boardName: string;
  open: boolean;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const outbox = useOutbox();
  const queue = useRemindersQueue();
  const [error, setError] = useState("");
  const remindersQuery = useQuery({
    queryKey: remindersKey,
    queryFn: () => fetchKanbanReminders(),
    enabled: open,
    // Offline, offer at once rather than after retries.
    retry: false,
  });
  // Offline (the read paused or failed) with no list cached, the queue's
  // own reminders are all it knows.
  const known =
    remindersQuery.data ?? (remindersQuery.isError || remindersQuery.fetchStatus === "paused" ? [] : undefined);
  const existing = known && withQueuedReminders(known, outbox.items);
  const missing = existing ? missingWeekReminders(boardName, existing) : undefined;

  const add = useMutation({
    mutationFn: async () => {
      for (const r of missing ?? []) await queue.create({ message: r.message, schedule: r.schedule });
    },
    onMutate: () => setError(""),
    onSuccess: onClose,
    onError: (err) => setError(kanbanErrorText(err, "Couldn't add the reminders")),
    onSettled: () => queryClient.invalidateQueries({ queryKey: remindersKey }),
  });

  // Nothing to offer once the owner has both.
  const show = open && missing !== undefined && missing.length > 0;
  const nothing = open && missing !== undefined && missing.length === 0;
  useEffect(() => {
    if (nothing) onClose();
  }, [nothing, onClose]);

  return (
    <Dialog open={show} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add weekly reminders?</DialogTitle>
          <DialogDescription>
            Ordinary recurring reminders for {boardName}, edited or deleted like any other.
          </DialogDescription>
        </DialogHeader>
        <ul className="grid gap-2" aria-label="Reminders to add">
          {missing?.map((r) => (
            <li key={r.message} className="flex items-start gap-3 rounded-lg border border-border p-3">
              <BellPlus className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
              <span className="min-w-0">
                <span className="block break-words text-sm">{r.message}</span>
                <span className="block font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
                  Every {r.schedule.weekdays.map((d) => weekdayNames[d]).join(", ")} at {r.schedule.time}
                </span>
              </span>
            </li>
          ))}
        </ul>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <DialogFooter className="gap-2">
          <Button variant="ghost" className="min-h-11" onClick={onClose}>
            Not now
          </Button>
          <Button className="min-h-11" disabled={add.isPending} onClick={() => add.mutate()}>
            Add reminders
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
