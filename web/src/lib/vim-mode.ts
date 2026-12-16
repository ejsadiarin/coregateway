import { useSyncExternalStore } from "react";
import { getCM, vim, Vim } from "@replit/codemirror-vim";
import { drawSelection, EditorView, panels } from "@codemirror/view";
import type { Extension } from "@codemirror/state";

// Vim keys in a page's editor (coregateway#168), turned on per device in
// Settings → Pages, with mappings written as a .vimrc writes them, one Ex
// command a line (inoremap kj <Esc>). The Vim mode runs those commands
// itself: there is no parser here.

export const DEFAULT_VIMRC = "inoremap kj <Esc>";

// The row under the scrolling page where the mode line goes, so it never
// sits on the text. The dashboard shell renders it; it is empty, and takes
// no room, unless an editor has Vim keys on.
export const MODE_ROW_ID = "editor-mode-row";

// vimTheme fits Vim's mode line to the page: a small monospace label, not
// a white bar, lined up with the text by the row's --mode-row-x. The block
// cursor and the selection are in the app's accent.
const vimTheme: Extension = EditorView.theme({
  ".cm-panels": { backgroundColor: "var(--background)", color: "var(--muted-foreground)" },
  ".cm-panels-bottom": { position: "sticky", bottom: "0", borderTop: "1px solid var(--border)" },
  ".cm-vim-panel": {
    boxSizing: "border-box",
    width: "100%",
    maxWidth: "96rem",
    margin: "0 auto",
    padding: "0.375rem var(--mode-row-x, 0)",
    fontFamily: "var(--font-mono, ui-monospace, monospace)",
    fontSize: "11px",
    letterSpacing: "0.18em",
  },
  ".cm-vim-panel input": { color: "var(--foreground)", fontFamily: "inherit", letterSpacing: "normal" },
  // As specific as CodeMirror's own rule for a focused editor, which would
  // otherwise win with its pale lilac.
  "&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground": {
    backgroundColor: "color-mix(in oklab, var(--primary) 28%, transparent)",
  },
  ".cm-fat-cursor": { background: "var(--primary) !important", color: "var(--background) !important" },
  "&:not(.cm-focused) .cm-fat-cursor": { background: "none !important", outline: "1px solid var(--primary) !important" },
});

// vimExtension is all an editor needs for Vim keys. Vim hides the browser's
// own selection, so drawSelection paints what visual mode has selected.
export function vimExtension(): Extension {
  const row = document.getElementById(MODE_ROW_ID);
  return [vim({ status: true }), drawSelection(), row ? panels({ bottomContainer: row }) : [], vimTheme];
}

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
