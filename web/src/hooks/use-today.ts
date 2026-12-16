import { useEffect, useState } from "react";
import { dateIn } from "@/lib/daily";
import { useUserTimezone } from "@/hooks/use-user-timezone";

// useToday is today's date in the user's timezone, which every service
// dates by; the device's until that is known. It turns over at midnight,
// and when a phone wakes on a new day.
export function useToday(): string {
  const timezone = useUserTimezone().data?.timezone;
  const [today, setToday] = useState(() => dateIn(timezone, new Date()));
  useEffect(() => {
    const look = () => setToday(dateIn(timezone, new Date()));
    look();
    const timer = setInterval(look, 30_000);
    document.addEventListener("visibilitychange", look);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", look);
    };
  }, [timezone]);
  return today;
}
