import { useSyncExternalStore } from "react";
import { getCM, Vim } from "@replit/codemirror-vim";
import { EditorView } from "@codemirror/view";
import type { Extension } from "@codemirror/state";

// Vim keys in a page's editor (coregateway#168), turned on per device in
// Settings → Pages, with mappings written as a .vimrc writes them, one Ex
// command a line (inoremap kj <Esc>). The Vim mode runs those commands
// itself: there is no parser here.

export const DEFAULT_VIMRC = "inoremap kj <Esc>";

// vimTheme fits Vim's mode line to the page: a small monospace label at
// the bottom of the screen while the page scrolls, not a white bar, and
// the block cursor in the app's accent.
export const vimTheme: Extension = EditorView.theme({
  ".cm-panels": { backgroundColor: "var(--background)", color: "var(--muted-foreground)" },
  ".cm-panels-bottom": { position: "sticky", bottom: "0", borderTop: "1px solid var(--border)" },
  ".cm-vim-panel": {
    padding: "0.375rem 0",
    fontFamily: "var(--font-mono, ui-monospace, monospace)",
    fontSize: "11px",
    letterSpacing: "0.18em",
  },
  ".cm-vim-panel input": { color: "var(--foreground)", fontFamily: "inherit", letterSpacing: "normal" },
  ".cm-fat-cursor": { background: "var(--primary) !important", color: "var(--background) !important" },
  "&:not(.cm-focused) .cm-fat-cursor": { background: "none !important", outline: "1px solid var(--primary) !important" },
});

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

// vimrcLines are the commands a vimrc runs: blank lines and comments (")
// left out, a leading colon taken off.
export function vimrcLines(vimrc: string): string[] {
  return vimrc
    .split("\n")
    .map((l) => l.trim().replace(/^:+/, ""))
    .filter((l) => l && !l.startsWith('"'));
}

// applyVimrc runs a vimrc's commands in view's Vim mode, after clearing
// the mappings an earlier one made (Vim's mappings are shared by every
// editor). It answers the lines Vim wouldn't take.
export function applyVimrc(view: EditorView, vimrc: string): string[] {
  const cm = getCM(view);
  if (!cm) return [];
  // Vim's state on the editor, which Ex commands read, is made on first use.
  Vim.maybeInitVimState_(cm);
  const ready = cm as Parameters<typeof Vim.handleEx>[0];
  Vim.mapclear();
  const refused: string[] = [];
  for (const line of vimrcLines(vimrc)) {
    try {
      Vim.handleEx(ready, line);
    } catch {
      refused.push(line);
    }
  }
  return refused;
}
