import { format, isToday, isYesterday } from "date-fns";
import { useState } from "react";
import { StatusWindow } from "@/components/messages/message-pop-up";
import { CLOCK } from "@/lib/format";
import { type CoreMessage, kindLabel } from "@/lib/messages";
import { cn } from "@/lib/utils";

// messageTime says when a message came, on this device's clock.
export function messageTime(iso: string): string {
  const at = new Date(iso);
  const time = format(at, CLOCK);
  if (isToday(at)) return time;
  return `${isYesterday(at) ? "Yesterday" : format(at, "EEE d MMM")}, ${time}`;
}

// MessageList is messages as rows, an unread one marked; a tap opens it
// in the status window, over the same page, and closing that reads it.
export function MessageList({ messages, onRead }: { messages: CoreMessage[]; onRead: (m: CoreMessage) => void }) {
  const [open, setOpen] = useState<CoreMessage | null>(null);
  return (
    <>
      <ul className="divide-y divide-border">
        {messages.map((m) => (
          <li key={m.id}>
            <button
              type="button"
              className="flex min-h-16 w-full items-start gap-3 py-3 text-left"
              onClick={() => setOpen(m)}
            >
              <span className={cn("mt-2 size-1.5 shrink-0 rounded-full", m.read_at ? "bg-transparent" : "bg-primary")} aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="line-clamp-2 font-medium">
                  {m.title}
                  {!m.read_at && <span className="sr-only"> (unread)</span>}
                </span>
                <span className="block text-sm leading-snug text-muted-foreground">{m.body || kindLabel(m.kind)}</span>
              </span>
              <time dateTime={m.created_at} className="mt-0.5 shrink-0 font-mono text-[11px] tabular-nums text-muted-foreground">
                {messageTime(m.created_at)}
              </time>
            </button>
          </li>
        ))}
      </ul>
      {open && (
        <StatusWindow
          key={open.id}
          message={open}
          when={messageTime(open.created_at)}
          onClose={() => {
            setOpen(null);
            onRead(open);
          }}
        />
      )}
    </>
  );
}
