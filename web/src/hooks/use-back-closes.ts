import { useEffect, useRef } from "react";

// useBackCloses makes what a page has open (a dialog, a sheet) its own
// history entry, on the same page (coregateway#160): a phone's Back, or the
// browser's, closes it and stays where the page was, scroll and all. Closed
// from inside (Cancel, Save, a swipe), its entry is taken back off, so
// Back after that leaves the page as before.
//
// The entry is the page's own with a mark added, so the router sees the
// same place; Back is heard straight from the browser, so closing doesn't
// wait on the router's render.
//
// Several can be open at once, one over another (coregateway#238): Back
// closes the top one. An entry that couldn't be taken off when its owner
// closed (another was above it, or the page moved on) is dead: Back steps
// over it.

const markOf = () => (window.history.state as { backCloses?: string } | null)?.backCloses;
const dead = new Set<string>();
let made = 0;

// Taking an entry off is not instant. Until the browser has, a new entry
// would be the one it takes: those wait.
let leaving = false;
let waiting: (() => void)[] = [];
function stepBack() {
  leaving = true;
  window.history.back();
}
function onceSettled(run: () => void) {
  if (leaving) waiting.push(run);
  else run();
}
if (typeof window !== "undefined") {
  // Heard before any owner's own listener, which are all added later.
  window.addEventListener("popstate", () => {
    leaving = false;
    const mark = markOf();
    if (mark && dead.has(mark)) return stepBack();
    const next = waiting;
    waiting = [];
    // Once every listener has heard this one.
    if (next.length > 0) setTimeout(() => next.forEach((run) => run()), 0);
  });
}

export function useBackCloses(open: boolean, close: () => void) {
  const latestClose = useRef(close);
  useEffect(() => {
    latestClose.current = close;
  });

  useEffect(() => {
    if (!open) return;
    // Ours to take off: pushed, and not yet popped by Back.
    let mark: string | null = null;
    let live = true;
    onceSettled(() => {
      if (!live) return;
      mark = `${Date.now().toString(36)}-${made++}`;
      window.history.pushState({ ...(window.history.state ?? {}), backCloses: mark }, "");
    });
    const onPop = () => {
      const now = markOf();
      if (!mark || now === mark || (now && dead.has(now))) return;
      mark = null;
      latestClose.current();
    };
    window.addEventListener("popstate", onPop);
    return () => {
      live = false;
      window.removeEventListener("popstate", onPop);
      if (!mark) return;
      dead.add(mark);
      if (markOf() === mark) stepBack();
    };
  }, [open]);
}
