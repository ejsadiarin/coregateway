import { useCallback, useEffect, useRef, useState } from "react";

type Lock = { release(): Promise<void> };

// useCountdown runs a timer by the clock, so it is right after the screen
// slept or the tab was away, and asks the phone to keep its screen on while
// it runs. onDone is called once, when it reaches zero.
export function useCountdown(seconds: number, onDone?: () => void) {
  const [elapsed, setElapsed] = useState(0);
  const [running, setRunning] = useState(false);
  const from = useRef(0);
  const done = useRef(onDone);
  done.current = onDone;

  useEffect(() => {
    if (!running) return;
    let lock: Lock | undefined;
    let stopped = false;
    const hold = () => {
      if (document.visibilityState !== "visible") return;
      const wake = (navigator as Navigator & { wakeLock?: { request(kind: "screen"): Promise<Lock> } }).wakeLock;
      wake
        ?.request("screen")
        .then((l) => (stopped ? void l.release() : (lock = l)))
        .catch(() => {});
    };
    const tick = () => {
      const now = (Date.now() - from.current) / 1000;
      if (now < seconds) return setElapsed(now);
      setElapsed(seconds);
      setRunning(false);
      navigator.vibrate?.(250);
      done.current?.();
    };
    const visible = () => {
      hold();
      tick();
    };
    hold();
    const timer = setInterval(tick, 200);
    document.addEventListener("visibilitychange", visible);
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", visible);
      void lock?.release().catch(() => {});
    };
  }, [running, seconds]);

  const start = useCallback(() => {
    from.current = Date.now() - elapsed * 1000;
    setRunning(true);
  }, [elapsed]);
  const pause = useCallback(() => setRunning(false), []);
  const reset = useCallback(() => {
    setRunning(false);
    setElapsed(0);
  }, []);
  return { elapsed, left: seconds - elapsed, running, finished: elapsed >= seconds, start, pause, reset };
}
