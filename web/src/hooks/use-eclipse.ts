import { useEffect, useMemo, useState } from "react";
import type { City } from "@/lib/weather";
import { useMinute } from "./use-clock";

type Eclipses = typeof import("@/lib/eclipse");

// useEclipses loads the eclipse reckoning once Home has shown: it is a big
// file for something seldom needed at once. Null until then, or offline.
function useEclipses(after: number): Eclipses | null {
  const [lib, setLib] = useState<Eclipses | null>(null);
  useEffect(() => {
    const timer = setTimeout(() => void import("@/lib/eclipse").then((m) => setLib(() => m), () => {}), after);
    return () => clearTimeout(timer);
  }, [after]);
  return lib;
}

// useEclipse is the eclipse going on now, read again as the minutes pass.
export function useEclipse(city: City | null, timeZone?: string) {
  const lib = useEclipses(800);
  const now = useMinute();
  return useMemo(() => lib?.eclipseNow(now.getTime(), city, timeZone) ?? null, [lib, now, city, timeZone]);
}

// useNextEclipses is the next of the sun and of the moon, found once the
// sheet that lists them has slid in.
export function useNextEclipses(city: City | null, timeZone?: string) {
  const lib = useEclipses(500);
  return useMemo(() => (lib && city ? lib.nextEclipses(Date.now(), city, timeZone) : null), [lib, city, timeZone]);
}
