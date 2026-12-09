import { useEffect, useId, useRef } from "react";

// useBackCloses makes what a page has open (a dialog, a sheet) its own
// history entry, on the same page (coregateway#160): a phone's Back, or the
// browser's, closes it and stays where the page was, scroll and all. Closed
// from inside (Cancel, Save, a swipe), its entry is taken back off, so
// Back after that leaves the page as before.
//
// The entry is the page's own with a mark added, so the router sees the
// same place; Back is heard straight from the browser, so closing doesn't
// wait on the router's render.
export function useBackCloses(open: boolean, close: () => void) {
  const id = useId();
  const latestClose = useRef(close);
  useEffect(() => {
    latestClose.current = close;
  });
  // The entry is ours to take off: pushed, and not yet popped by Back.
  const pushed = useRef(false);
  const ours = () => (window.history.state as { backCloses?: string } | null)?.backCloses === id;

  useEffect(() => {
    if (open && !pushed.current) {
      pushed.current = true;
      window.history.pushState({ ...(window.history.state ?? {}), backCloses: id }, "");
    } else if (!open && pushed.current) {
      pushed.current = false;
      if (ours()) window.history.back();
    }
    // ours reads the browser, not React.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, id]);

  useEffect(() => {
    const onPop = () => {
      if (!pushed.current || ours()) return;
      pushed.current = false;
      latestClose.current();
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
}
