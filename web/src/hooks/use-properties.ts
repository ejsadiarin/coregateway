import { useEffect, useState } from "react";

// The entry whose box stays open over a rename: the shell draws a new
// screen for every path, and a new date renames an entry.
let renamedTo = "";

// useProperties is whether the box shows. It starts closed on every entry
// or page (id), save for one just renamed with it open.
export function useProperties(id: string) {
  const [open, setOpen] = useState(() => renamedTo === id);
  // Opened once, the box stays drawn while hidden, so a half-written
  // property isn't lost.
  const [drawn, setDrawn] = useState(open);
  useEffect(() => {
    renamedTo = "";
  }, []);
  return {
    open,
    drawn,
    toggle: () => {
      // Leaving a field saves it; a phone's tap on a button may not.
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      setDrawn(true);
      setOpen(!open);
    },
    // follow keeps the box as it is when the entry is renamed to `to`.
    follow: (to: string) => {
      if (open) renamedTo = to;
    },
  };
}
