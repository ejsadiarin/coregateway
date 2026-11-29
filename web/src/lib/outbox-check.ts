import type { OutboxItem } from "@/lib/outbox";
import { KanbanRequestError } from "@/lib/kanban";

// enqueueChecked keeps an online refusal in front of the owner: a 400/409
// is discarded so the form can be fixed and saved again; a 404 stays in the
// queue as deleted on another device, with its content (ADR-0009).
// A form waits this long for the service's first answer before letting the
// write carry on in the queue.
const SETTLE_MS = 8000;

export type QueueIO = {
  enqueue(item: OutboxItem): Promise<void>;
  settled(key: string, ms: number): Promise<"sent" | "waiting" | OutboxItem>;
  discard(key: string): Promise<void>;
};

export async function enqueueChecked(item: OutboxItem, io: QueueIO): Promise<void> {
  await io.enqueue(item);
  if (typeof navigator !== "undefined" && navigator.onLine === false) return;
  const answer = await io.settled(item.key, SETTLE_MS);
  if (typeof answer !== "object" || answer.state !== "refused") return;
  if (answer.status !== 404) await io.discard(answer.key);
  throw new KanbanRequestError("saving", answer.status ?? 400, answer.reason ?? "");
}
