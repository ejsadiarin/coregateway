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

// addressOutdated says whether a notification would open CORE somewhere other
// than where the app is running now. From localhost, the stored one stays.
export function addressOutdated(stored: string | null, origin: string): boolean {
  const current = coreAddress(origin);
  return current !== null && current !== stored;
}

// quietText says what quiet hours do as they are set.
export function quietText(quiet: AlertSettings["quiet_hours"]): string {
  return quiet.on
    ? `From ${quiet.start} to ${quiet.end}, everything arrives as an ordinary notification. Nothing is held back.`
    : "The levels above apply at any hour.";
}
