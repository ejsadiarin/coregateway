import { useEffect, useRef, type RefObject } from "react";

// useSwipeDown follows a finger pulling down from anywhere in an element,
// or anywhere on the screen, to close what is open (coregateway#238). A
// list that is scrolled scrolls back first, and a sideways swipe is left to
// whatever is under it. `move` hears how far, in px; `end` whether letting
// go there closes it, and how fast the finger was going (px/s).
//
// Touch events, not pointer ones: only a touchmove can be kept from
// becoming a scroll once it has begun, so no touch-action is needed and
// lists inside still scroll (coregateway#233).

const SLOP = 10;
const FAR = 90;
const FAST = 550;

// swipeCloses says whether a pull let go here closes. Flicked back up, it
// doesn't, however far down it was.
export const swipeCloses = (distance: number, speed: number) => (distance > FAR && speed > -200) || speed > FAST;

const scrolled = (from: Element | null) => {
  for (let el = from; el; el = el.parentElement) {
    if (el.scrollTop > 0 && /auto|scroll/.test(getComputedStyle(el).overflowY)) return true;
  }
  return false;
};

export function useSwipeDown(
  where: RefObject<HTMLElement | null> | "screen",
  on: boolean,
  handlers: { move: (distance: number) => void; end: (closes: boolean, speed: number) => void },
) {
  const latest = useRef(handlers);
  useEffect(() => {
    latest.current = handlers;
  });
  useEffect(() => {
    const el = where === "screen" ? document.documentElement : where.current;
    if (!on || !el) return;
    let from: { x: number; y: number; target: Element } | null = null;
    let held = false;
    let trail: { t: number; y: number }[] = [];

    const finish = (y: number, cancelled: boolean) => {
      if (from && held) {
        const first = trail[0];
        const speed = first ? ((y - first.y) / Math.max(8, performance.now() - first.t)) * 1000 : 0;
        latest.current.end(!cancelled && swipeCloses(y - from.y, speed), speed);
      }
      from = null;
      held = false;
    };
    const start = (e: TouchEvent) => {
      // A second finger ends it.
      if (e.touches.length > 1) return finish(0, true);
      const { clientX: x, clientY: y } = e.touches[0];
      from = e.target instanceof Element ? { x, y, target: e.target } : null;
      held = false;
    };
    const move = (e: TouchEvent) => {
      if (!from) return;
      const { clientX, clientY } = e.touches[0];
      if (!held) {
        const dx = Math.abs(clientX - from.x);
        const dy = clientY - from.y;
        if (Math.max(dx, Math.abs(dy)) < SLOP) return;
        if (dy <= dx || !e.cancelable || scrolled(from.target)) {
          from = null;
          return;
        }
        held = true;
        from.y = clientY;
        trail = [];
      }
      if (e.cancelable) e.preventDefault();
      trail = [...trail, { t: performance.now(), y: clientY }].slice(-5);
      latest.current.move(Math.max(0, clientY - from.y));
    };
    const end = (e: TouchEvent) => finish(e.changedTouches[0].clientY, false);
    const cancel = () => finish(0, true);

    el.addEventListener("touchstart", start, { passive: true });
    el.addEventListener("touchmove", move, { passive: false });
    el.addEventListener("touchend", end);
    el.addEventListener("touchcancel", cancel);
    return () => {
      el.removeEventListener("touchstart", start);
      el.removeEventListener("touchmove", move);
      el.removeEventListener("touchend", end);
      el.removeEventListener("touchcancel", cancel);
    };
  }, [on, where]);
}
