import { useSyncExternalStore } from "react";

// The Vim keys' settings, kept on this device, apart from the Vim mode
// itself (lib/vim-mode): the shell and the command palette read these on
// every page, and mustn't bring the editor with them.

export const DEFAULT_VIMRC = "inoremap kj <Esc>";

// The row under the scrolling page where the mode line goes, so it never
// sits on the text. The dashboard shell renders it; it is empty, and takes
// no room, unless an editor has Vim keys on.
export const MODE_ROW_ID = "editor-mode-row";

const ON_KEY = "pages:vim";
const RC_KEY = "pages:vimrc";

export interface VimSettings {
  on: boolean;
  vimrc: string;
}

function read(): VimSettings {
  try {
    return { on: localStorage.getItem(ON_KEY) === "1", vimrc: localStorage.getItem(RC_KEY) ?? DEFAULT_VIMRC };
  } catch {
    return { on: false, vimrc: DEFAULT_VIMRC };
  }
}

let current = read();
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((l) => l());

export function setVimSettings(next: Partial<VimSettings>): void {
  current = { ...current, ...next };
  try {
    localStorage.setItem(ON_KEY, current.on ? "1" : "0");
    localStorage.setItem(RC_KEY, current.vimrc);
  } catch {
    // Storage blocked: kept for this visit.
  }
  tell();
}

// Another tab changing them is followed here too.
if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key !== ON_KEY && e.key !== RC_KEY) return;
    current = read();
    tell();
  });
}

export function useVimSettings(): VimSettings {
  return useSyncExternalStore(
    (onChange) => {
      listeners.add(onChange);
      return () => listeners.delete(onChange);
    },
    () => current,
  );
}
