import { useEffect, useState } from "react";
import { useUserTimezone } from "@/hooks/use-user-timezone";

const hourIn = (timeZone: string | undefined, at: Date): number => {
  const hour = (zone?: string) => Number(new Intl.DateTimeFormat("en-GB", { timeZone: zone, hour: "2-digit", hourCycle: "h23" }).format(at));
  try {
    return hour(timeZone);
  } catch {
    return hour();
  }
};

// useHour is the hour now, 0 to 23, in the user's timezone, as useToday is
// its date.
export function useHour(): number {
  const timezone = useUserTimezone().data?.timezone;
  const [hour, setHour] = useState(() => hourIn(timezone, new Date()));
  useEffect(() => {
    const look = () => setHour(hourIn(timezone, new Date()));
    look();
    const timer = setInterval(look, 30_000);
    document.addEventListener("visibilitychange", look);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", look);
    };
  }, [timezone]);
  return hour;
}

// useMinute is the time now, read again every half minute and when the
// phone wakes, so what is over drops off.
export function useMinute(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const look = () => setNow(new Date());
    const timer = setInterval(look, 30_000);
    document.addEventListener("visibilitychange", look);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", look);
    };
  }, []);
  return now;
}
