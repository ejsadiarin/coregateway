import { useEffect, useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { useNavigate } from "react-router-dom";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { HudCorners } from "@/components/ui/hud-frame";
import { useAuth } from "@/contexts/auth-context";
import { useOutbox } from "@/contexts/outbox-context";
import { useMessages } from "@/hooks/use-messages";
import { type CoreMessage, kindLabel, openOf, popUpOf } from "@/lib/messages";
import { newId } from "@/lib/new-id";
import { nextSeq } from "@/lib/outbox-notes";
import { cn } from "@/lib/utils";
import { kanbanCardMoveItem } from "@/pages/dashboard/kanban/kanban-outbox";
import { queuedReminder, reminderCreateItem } from "@/pages/dashboard/kanban/reminders-outbox";

const SNOOZE_MS = 10 * 60 * 1000;
// As long as the closing in app.css (.status-window).
const LEAVE_MS = 170;

// busy says opening now would interrupt: the owner is typing, something else
// is open over the page, or nobody is looking.
function busy(): boolean {
  if (document.visibilityState !== "visible") return true;
  const at = document.activeElement;
  if (at instanceof HTMLElement && (at.isContentEditable || at.matches("input, textarea, select"))) return true;
  return document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]') !== null;
}

// MessagePopUp is the status window: a message that has just come, framed,
// over whatever page is open. One at a time, and never while the owner is
// typing or another window is open: it waits. Closing it reads it.
export function MessagePopUp() {
  const { messages, read } = useMessages();
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set());
  const [open, setOpen] = useState<CoreMessage | null>(null);

  useEffect(() => {
    if (open) return;
    const look = () => {
      const next = popUpOf(messages, closed, Date.now());
      if (next && !busy()) setOpen(next);
    };
    // After the page has settled; then again while one waits its turn.
    const soon = setTimeout(look, 300);
    const timer = setInterval(look, 1500);
    return () => {
      clearTimeout(soon);
      clearInterval(timer);
    };
  }, [messages, closed, open]);

  if (!open) return null;
  // Read on another device meanwhile: nothing left to say.
  const readElsewhere = messages.some((m) => m.id === open.id && m.read_at);
  const close = () => {
    setClosed((c) => new Set(c).add(open.id));
    setOpen(null);
    if (!readElsewhere) void read([open.id]);
  };
  return <StatusWindow key={open.id} message={open} onClose={close} />;
}

// StatusWindow is one message, framed. With when it is one read again from the
// list: it says when it came, and only offers its card, since snoozing or
// accepting it has had its moment.
export function StatusWindow({ message, when, onClose: gone }: { message: CoreMessage; when?: string; onClose: () => void }) {
  // Closing plays before the window goes, and before the page behind it is
  // told, whose drawing again would make it stutter.
  const [open, setOpen] = useState(true);
  const onClose = () => setOpen(false);
  const latest = useRef(gone);
  useEffect(() => {
    latest.current = gone;
  });
  useEffect(() => {
    if (open) return;
    const timer = setTimeout(() => latest.current(), LEAVE_MS);
    return () => clearTimeout(timer);
  }, [open]);
  const navigate = useNavigate();
  const { user } = useAuth();
  const outbox = useOutbox();
  const go = () => {
    gone();
    navigate(...openOf(message));
  };
  const made = () => ({ account: user?.id ?? "", now: new Date(), seq: nextSeq() });

  const snooze = () => {
    const m = made();
    const schedule = { kind: "once" as const, at: new Date(m.now.getTime() + SNOOZE_MS).toISOString() };
    const card = message.card && { id: message.card.id, board_id: message.card.board_id, title: "" };
    const reminder = queuedReminder({ id: newId(), message: message.title, schedule, card: card ?? undefined, now: m.now });
    // The card is in coreban already: nothing to wait for.
    void outbox.enqueue({ ...reminderCreateItem({ ...m, reminder, schedule }), after: [] });
    onClose();
  };
  const done = () => {
    const { id, board_id, done_column_id } = message.card!;
    const index = Number.MAX_SAFE_INTEGER;
    void outbox.enqueue({
      ...kanbanCardMoveItem({ ...made(), boardId: board_id, cardId: id, columnId: done_column_id!, index }),
      after: [],
    });
    onClose();
  };

  const actions =
    when !== undefined ? (
      <>
        {message.card && (
          <Button variant="outline" className="h-12 flex-1 text-base" onClick={go}>
            Open card
          </Button>
        )}
        <Button className="h-12 flex-1 text-base" onClick={onClose}>
          Got it
        </Button>
      </>
    ) : message.kind === "reminder" ? (
      <>
        {outbox.enabled && (
          <Button variant="outline" className="h-12 flex-1 text-base" onClick={snooze}>
            Snooze 10 min
          </Button>
        )}
        {outbox.enabled && message.card?.done_column_id ? (
          <Button className="h-12 flex-1 text-base" onClick={done}>
            Done
          </Button>
        ) : (
          <Button className="h-12 flex-1 text-base" onClick={onClose}>
            Got it
          </Button>
        )}
      </>
    ) : message.kind === "quests_cleared" ? (
      <Button className="h-12 flex-1 text-base" onClick={go}>
        See your status
      </Button>
    ) : (
      <Button className="h-12 flex-1 text-base" onClick={go}>
        {message.kind === "quests_morning" ? "Accept" : "See what's left"}
      </Button>
    );

  return (
    <Dialog.Root open={open} onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/65 duration-200 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:fill-mode-forwards" />
        <Dialog.Content
          className="status-window fixed left-1/2 top-[42%] z-50 w-[min(calc(100vw-2.5rem),26rem)] -translate-x-1/2 -translate-y-1/2 p-6 text-popover-foreground focus:outline-none"
          onOpenAutoFocus={(e) => {
            // The window itself takes focus, so Enter or Space pressed as it
            // opens doesn't act on it.
            e.preventDefault();
            (e.currentTarget as HTMLElement).focus();
          }}
        >
          <span aria-hidden className="status-window-panel absolute inset-0 border border-primary/30 bg-popover" />
          <HudCorners />
          <div className="status-window-words relative">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium text-primary">
                {kindLabel(message.kind)}
                {when && <span className="ml-2 font-mono text-xs font-normal tabular-nums text-muted-foreground">{when}</span>}
              </p>
              <Dialog.Close asChild>
                <Button variant="ghost" size="icon" className="-mr-3 -mt-2 size-11 text-muted-foreground" aria-label="Close">
                  <X className="h-4 w-4" aria-hidden />
                </Button>
              </Dialog.Close>
            </div>
            <Dialog.Title
              className={cn(
                "mt-2 text-balance text-2xl font-semibold leading-tight tracking-tight",
                when ? "max-h-[40vh] overflow-y-auto break-words" : "line-clamp-4",
              )}
            >
              {message.card && !when ? (
                <button type="button" className="text-left underline-offset-4 hover:underline" onClick={go}>
                  {message.title}
                </button>
              ) : (
                message.title
              )}
            </Dialog.Title>
            <Dialog.Description className="mt-2 text-pretty text-muted-foreground empty:hidden">{message.body}</Dialog.Description>
            <div className="mt-6 flex gap-2">{actions}</div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
