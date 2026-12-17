import { MessageList } from "@/components/messages/message-list";
import { Button } from "@/components/ui/button";
import { useAllMessages, useMessages } from "@/hooks/use-messages";

// MessagesPage is everything Core told the owner in the last 90 days.
export default function MessagesPage() {
  const all = useAllMessages();
  const { read } = useMessages();
  const messages = all.data?.messages ?? [];
  const unread = messages.filter((m) => !m.read_at).map((m) => m.id);
  return (
    <div className="mx-auto max-w-4xl px-4 py-6 md:px-6">
      <div className="flex min-h-11 items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold leading-none tracking-tighter md:text-4xl">Messages</h1>
        {unread.length > 0 && (
          <Button variant="ghost" className="min-h-11" onClick={() => void read(unread)}>
            Mark all read
          </Button>
        )}
      </div>
      {all.isLoading ? (
        <div className="mt-4 h-40 animate-pulse rounded bg-muted" role="status" aria-label="Loading messages" />
      ) : all.isError && !all.data ? (
        <div className="mt-4">
          <p className="text-muted-foreground">Couldn't load your messages.</p>
          <Button variant="outline" className="mt-3 min-h-11" onClick={() => void all.refetch()}>
            Retry
          </Button>
        </div>
      ) : messages.length === 0 ? (
        <p className="mt-4 text-muted-foreground">Nothing yet. Quests and reminders leave a message here, kept for 90 days.</p>
      ) : (
        <div className="mt-2">
          <MessageList messages={messages} onOpen={(m) => void read([m.id])} />
        </div>
      )}
    </div>
  );
}
