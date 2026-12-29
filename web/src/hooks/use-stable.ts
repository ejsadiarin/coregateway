import { useCallback, useRef } from "react";

// useStable gives a function that stays the same between renders and always
// runs the newest one, so a memoised child isn't drawn again for a handler.
export function useStable<A extends unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
  const latest = useRef(fn);
  latest.current = fn;
  return useCallback((...args: A) => latest.current(...args), []);
}
