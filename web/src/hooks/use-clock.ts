import { useEffect, useState } from "react";
import { useUserTimezone } from "@/hooks/use-user-timezone";

export const minuteIn = (timeZone: string | undefined, at: Date): number => {
  const read = (zone?: string) => {
    const parts = new Intl.DateTimeFormat("en-GB", { timeZone: zone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(at);
    const v = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
    return v("hour") * 60 + v("minute");
  };
  try {
    return read(timeZone);
  } catch {
    return read();
  }
};

// useMinuteOfDay is the time now as minutes since midnight, 0 to 1439, in
// the user's timezone, as useToday is its date. It is read again every half
// minute and when the phone wakes, so what shows it moves on by itself.
export function useMinuteOfDay(): number {
  const timezone = useUserTimezone().data?.timezone;
  const [minute, setMinute] = useState(() => minuteIn(timezone, new Date()));
  useEffect(() => {
    const look = () => setMinute(minuteIn(timezone, new Date()));
    look();
    const timer = setInterval(look, 30_000);
    document.addEventListener("visibilitychange", look);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", look);
    };
  }, [timezone]);
  return minute;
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
