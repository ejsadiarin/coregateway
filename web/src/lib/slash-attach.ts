import { autocompletion, type CompletionContext, type CompletionResult } from "@codemirror/autocomplete";
import { syntaxTree } from "@codemirror/language";
import type { Extension } from "@codemirror/state";
import { EditorView } from "@codemirror/view";

// Typing / in a page or a journal entry offers to attach a file where the
// cursor is (coregateway#261). It shows at the start of a line or after a
// space, not inside a word, an address or code, and goes once what follows
// the / is none of its words.

const WORDS = ["attach", "file", "image", "photo", "picture", "video", "pdf", "upload"];

// slashWord is what is typed after a / that can open the menu, or null.
export function slashWord(before: string): string | null {
  const m = /(?:^|\s)\/([a-z]*)$/i.exec(before);
  const word = m?.[1].toLowerCase();
  return word !== undefined && WORDS.some((w) => w.startsWith(word)) ? word : null;
}

// slashAttach is the menu; attach answers what opens the file picker, or
// undefined where files can't be attached.
export function slashAttach(attach: () => (() => void) | undefined): Extension {
  const source = (ctx: CompletionContext): CompletionResult | null => {
    const open = attach();
    if (!open) return null;
    const line = ctx.state.doc.lineAt(ctx.pos);
    const word = slashWord(line.text.slice(0, ctx.pos - line.from));
    if (word === null) return null;
    for (let n: ReturnType<typeof syntaxTree>["topNode"] | null = syntaxTree(ctx.state).resolveInner(ctx.pos, -1); n; n = n.parent) {
      if (/Code/.test(n.name)) return null;
    }
    return {
      from: ctx.pos - word.length - 1,
      filter: false,
      // Kept up with typing at once: looked up again for every letter, the
      // menu would drop a tap that lands in between.
      update: (_result, _from, _to, now) => source(now),
      options: [
        {
          label: "Attach a file",
          detail: "photo, video or document",
          apply: (view, _c, from, to) => {
            view.dispatch({ changes: { from, to }, userEvent: "delete" });
            open();
          },
        },
      ],
    };
  };
  return [
    autocompletion({ override: [source], icons: false }),
    EditorView.theme({
      ".cm-tooltip.cm-tooltip-autocomplete": {
        backgroundColor: "var(--popover)",
        color: "var(--popover-foreground)",
        border: "1px solid var(--border)",
        borderRadius: "0.5rem",
        padding: "0.25rem",
        boxShadow: "0 8px 24px rgb(0 0 0 / 0.25)",
      },
      ".cm-tooltip.cm-tooltip-autocomplete > ul": { fontFamily: "inherit", fontSize: "0.875rem", maxWidth: "calc(100vw - 2rem)" },
      ".cm-tooltip.cm-tooltip-autocomplete > ul > li": {
        display: "flex",
        alignItems: "center",
        gap: "0.5rem",
        minHeight: "2.75rem",
        padding: "0 0.75rem",
        borderRadius: "0.375rem",
      },
      ".cm-tooltip.cm-tooltip-autocomplete > ul > li[aria-selected]": {
        backgroundColor: "var(--accent)",
        color: "var(--accent-foreground)",
      },
      ".cm-completionDetail": { margin: "0", fontStyle: "normal", opacity: "0.7" },
    }),
  ];
}
