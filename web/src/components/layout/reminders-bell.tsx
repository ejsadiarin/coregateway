import { useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { format, isToday, isTomorrow } from "date-fns";
import { Bell, BellOff, Settings2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { fetchKanbanReminders, remindersKey } from "@/lib/kanban";
import { bellOf } from "@/lib/reminder-bell";
import { CLOCK } from "@/lib/format";
import { kindLabel, openOf } from "@/lib/messages";
import { useMessages } from "@/hooks/use-messages";
import { messageTime } from "@/components/messages/message-list";
import { cn } from "@/lib/utils";
import type { KanbanReminder } from "@/types/kanban";

// when says when a reminder next goes out, on this device's clock.
function when(iso: string): string {
  const at = new Date(iso);
  const day = isToday(at) ? "Today" : isTomorrow(at) ? "Tomorrow" : format(at, "EEE d MMM");
  return `${day}, ${format(at, CLOCK)}`;
}

const held: Record<NonNullable<KanbanReminder["paused"]>, string> = {
  no_notification_target: "won't send: no notification target",
  card_completed: "quiet: its card is Done",
  card_archived: "quiet: its card is archived",
};

// How many messages the bell lists before pointing to all of them.
const MESSAGES = 4;

// RemindersBell is the header's bell: the latest messages from Core, with a
// badge for the unread ones, and the next reminders. Closing it reads what
// it showed.
export function RemindersBell() {
  const navigate = useNavigate();
  const query = useQuery({
    queryKey: remindersKey,
    queryFn: () => fetchKanbanReminders(),
    staleTime: 60_000,
    refetchInterval: 60_000,
  });
  const bell = bellOf(query.data ?? [], new Date());
  const { messages, unread, isSuccess, read } = useMessages();
  const latest = messages.slice(0, MESSAGES);

  // The bell wiggles once, and its badge pops, each time a message comes
  // while the app is open; what is already unread when it opens, or a count
  // going down, leaves them still.
  const reduce = useReducedMotion();
  const [seen, setSeen] = useState<number | null>(null);
  const [rings, setRings] = useState(0);
  if (isSuccess && unread !== seen) {
    if (seen !== null && unread > seen) setRings((n) => n + 1);
    setSeen(unread);
  }

  return (
    <DropdownMenu onOpenChange={(open) => !open && void read(latest.filter((m) => !m.read_at).map((m) => m.id))}>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative h-8 w-8 text-muted-foreground hover:bg-primary/10 hover:text-primary"
          aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
        >
          <motion.span
            key={`ring-${rings}`}
            className="flex origin-top"
            animate={rings > 0 && !reduce ? { rotate: [0, -16, 13, -9, 5, 0] } : undefined}
            transition={{ duration: 0.7, ease: "easeInOut" }}
          >
            <Bell className="h-4 w-4" />
          </motion.span>
          {unread > 0 && (
            <motion.span
              key={`due-${rings}`}
              initial={rings > 0 && !reduce ? { scale: 0.3, opacity: 0 } : false}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ type: "spring", bounce: 0.5, duration: 0.45 }}
              className="absolute -right-0.5 -top-0.5 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-destructive px-0.5 text-[9px] text-destructive-foreground"
            >
              {unread > 9 ? "9+" : unread}
            </motion.span>
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80 max-w-[calc(100vw-2rem)]">
        <DropdownMenuLabel className="text-xs font-medium text-muted-foreground">Messages</DropdownMenuLabel>
        {latest.length === 0 && <p className="px-2 pb-2 text-xs text-muted-foreground">Nothing yet.</p>}
        {latest.map((m) => (
          <DropdownMenuItem key={m.id} onClick={() => navigate(...openOf(m))} className="flex items-start gap-2">
            <span className={cn("mt-1.5 size-1.5 shrink-0 rounded-full", !m.read_at && "bg-primary")} aria-hidden />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm">
                {m.title}
                {!m.read_at && <span className="sr-only"> (unread)</span>}
              </span>
              <span className="block truncate text-xs text-muted-foreground">{m.body || kindLabel(m.kind)}</span>
            </span>
            <span className="mt-0.5 shrink-0 font-mono text-[11px] text-muted-foreground">{messageTime(m.created_at)}</span>
          </DropdownMenuItem>
        ))}
        {latest.length > 0 && <DropdownMenuItem onClick={() => navigate("/dashboard/status/messages")}>All messages</DropdownMenuItem>}
        <DropdownMenuSeparator />
        <DropdownMenuLabel className="text-xs font-medium text-muted-foreground">Next reminders</DropdownMenuLabel>

        {bell.noTarget && (
          <DropdownMenuItem onClick={() => navigate("/dashboard/settings#reminders")} className="items-start gap-2 text-destructive">
            <BellOff className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
            <span className="text-xs leading-snug">No notification target, so nothing will be sent. Set one in Settings.</span>
          </DropdownMenuItem>
        )}

        {query.isLoading && <p className="px-2 py-3 text-xs text-muted-foreground">Loading…</p>}
        {query.isError && <p className="px-2 py-3 text-xs text-destructive">Couldn't load your reminders.</p>}
        {query.isSuccess && bell.upcoming.length === 0 && (
          <p className="px-2 py-3 text-xs text-muted-foreground">Nothing coming up.</p>
        )}

        {bell.upcoming.map((r) => (
          <DropdownMenuItem
            key={r.id}
            onClick={() => navigate(r.card ? `/dashboard/kanban/${r.card.board_id}` : "/dashboard/kanban/reminders")}
            className="flex flex-col items-start gap-0.5"
          >
            <span className="w-full truncate text-sm">{r.message}</span>
            <span className="text-xs text-muted-foreground">
              {when(r.next_fire_at!)}
              {r.card && ` · ${r.card.title}`}
            </span>
            {r.paused && <span className="text-xs text-destructive">{held[r.paused]}</span>}
          </DropdownMenuItem>
        ))}

        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => navigate("/dashboard/kanban/reminders")}>
          {bell.more > 0 ? `All reminders (${bell.more} more)` : "All reminders"}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => navigate("/dashboard/settings#reminders")}>
          <Settings2 className="mr-2 h-3.5 w-3.5" aria-hidden />
          Notification settings
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
