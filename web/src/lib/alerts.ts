import type { AlertSettings } from "@/types/kanban";

// coreAddress is the address a notification should open CORE at: where the
// app is running now, unless only this machine can reach it.
export function coreAddress(origin: string): string | null {
  let host: string;
  try {
    host = new URL(origin).hostname;
  } catch {
    return null;
  }
  return host === "localhost" || host.startsWith("127.") || host === "[::1]" ? null : origin;
}

// quietText says what quiet hours do as they are set.
export function quietText(quiet: AlertSettings["quiet_hours"]): string {
  return quiet.on
    ? `From ${quiet.start} to ${quiet.end}, reminders arrive as ordinary notifications. None are held back.`
    : "Reminders use the level above at any hour.";
}
