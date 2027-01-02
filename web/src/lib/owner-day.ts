import { dateIn } from "@/lib/daily";

// The owner's calendar day, in the timezone saved on their account, which
// every service dates by (ADR-0005). The device's own zone stands in only
// until the saved one is known, or for nobody signed in. useUserTimezone
// keeps it set; a component that must redraw at midnight uses useToday.
let zone: string | undefined;

export function setOwnerZone(timezone: string | undefined): void {
  zone = timezone;
}

// ownerDay is the date (YYYY-MM-DD) a moment falls on for the owner.
export const ownerDay = (at: Date): string => dateIn(zone, at);

export const ownerToday = (): string => ownerDay(new Date());
