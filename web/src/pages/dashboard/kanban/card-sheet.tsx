import { useRef, type KeyboardEvent, type ReactNode } from "react";
import * as Dialog from "@radix-ui/react-dialog";

import { cn } from "@/lib/utils";

// CardSheet is the window a card opens in. The card editor, New card and a
// phone's calendar event all open in it, so they look the same. It is a
// plain pop-up: on a phone it floats in the middle, with room all round to
// tap it away, and nothing slides, so one card after another opens as fast
// as it is tapped. Callers close it through
// useSheetClose, instantly.
export function CardSheet({
  open,
  onDismiss,
  title,
  description,
  onKeyDown,
  className,
  children,
}: {
  open: boolean;
  // Escape or a tap outside.
  onDismiss: () => void;
  // Left out when the content names itself with its own DialogTitle.
  title?: string;
  description: string;
  onKeyDown?: (e: KeyboardEvent<HTMLDivElement>) => void;
  // Its size and place from sm up.
  className?: string;
  children: ReactNode;
}) {
  // What had focus before the window opened, to hand it back on close.
  const opener = useRef<HTMLElement | null>(null);
  if (open && !opener.current && typeof document !== "undefined") opener.current = document.activeElement as HTMLElement | null;
  if (!open && opener.current && !document.body.contains(opener.current)) opener.current = null;
  return (
    <Dialog.Root open={open} onOpenChange={(o) => !o && onDismiss()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/80" />
        <Dialog.Content
          // The window itself takes the focus, not its first field: that
          // would bring up a phone's keyboard.
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            (e.currentTarget as HTMLElement | null)?.focus({ preventScroll: true });
          }}
          // Focus goes back to what opened the window without scrolling to
          // it: a Feed or board scrolled so the card sits at an edge stays
          // where it was.
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            opener.current?.focus({ preventScroll: true });
            opener.current = null;
          }}
          onKeyDown={onKeyDown}
          // A toast's Undo is for the card: taking it leaves the card open.
          onPointerDownOutside={(e) => {
            if ((e.target as HTMLElement | null)?.closest("[data-toasts]")) e.preventDefault();
          }}
          className={cn(
            // bottom-sheet: how its buttons press and size to a mouse (app.css).
            "bottom-sheet fixed z-50 flex flex-col border border-border bg-popover pt-1 shadow-lg outline-none",
            "left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2",
            // A phone's floats in the middle; a keyboard shrinks the screen
            // it is in the middle of, so it moves up above it.
            "max-sm:max-h-[80dvh] max-sm:w-[calc(100vw-2rem)] max-sm:rounded-2xl max-sm:shadow-2xl",
            "sm:w-[min(720px,calc(100vw-3rem))] sm:rounded-3xl sm:pt-2",
            className,
          )}
        >
          {title && <Dialog.Title className="sr-only">{title}</Dialog.Title>}
          <Dialog.Description className="sr-only">{description}</Dialog.Description>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
