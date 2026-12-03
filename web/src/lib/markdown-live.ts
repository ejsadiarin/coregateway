import { syntaxTree } from "@codemirror/language";
import { HighlightStyle } from "@codemirror/language";
import { RangeSetBuilder, type EditorState } from "@codemirror/state";
import { Decoration, type DecorationSet, EditorView, ViewPlugin, type ViewUpdate, WidgetType } from "@codemirror/view";
import { tags } from "@lezer/highlight";

// Live preview for the markdown editor (#136), after Obsidian's: text shows
// formatted as it is typed, and the marks that format it (**, #, `, the
// link's URL) hide on every line but the ones being edited, where they are
// needed to change it.

// The marks hidden away from the cursor. A list's bullet becomes a dot
// rather than disappearing.
const HIDDEN = new Set(["HeaderMark", "EmphasisMark", "CodeMark", "StrikethroughMark", "LinkMark", "URL", "QuoteMark"]);

class Bullet extends WidgetType {
  toDOM() {
    const el = document.createElement("span");
    el.className = "cm-md-bullet";
    el.textContent = "•";
    return el;
  }
  eq() {
    return true;
  }
}

// activeLines are the line numbers the selection touches.
function activeLines(state: EditorState): Set<number> {
  const lines = new Set<number>();
  for (const r of state.selection.ranges) {
    const from = state.doc.lineAt(r.from).number;
    const to = state.doc.lineAt(r.to).number;
    for (let n = from; n <= to; n++) lines.add(n);
  }
  return lines;
}

// hiddenMarks decorates the marks of every visible line the cursor isn't
// on. A code block keeps its fences, and a link written as a bare URL keeps
// it: there is nothing else to show.
export function hiddenMarks(view: EditorView, focused: boolean): DecorationSet {
  const { state } = view;
  const active = focused ? activeLines(state) : new Set<number>();
  const builder = new RangeSetBuilder<Decoration>();
  for (const { from, to } of view.visibleRanges) {
    syntaxTree(state).iterate({
      from,
      to,
      enter: (node) => {
        if (node.name === "FencedCode" || node.name === "Autolink") return false;
        const line = state.doc.lineAt(node.from);
        if (active.has(line.number)) return;
        if (node.name === "ListMark") {
          const mark = state.sliceDoc(node.from, node.to);
          if (mark === "-" || mark === "*" || mark === "+") {
            builder.add(node.from, node.to, Decoration.replace({ widget: new Bullet() }));
          }
          return;
        }
        if (node.name === "URL" && node.node.parent?.name !== "Link") return;
        if (!HIDDEN.has(node.name)) return;
        let end = node.to;
        // A heading's # takes the space after it; a quote's > its space.
        if ((node.name === "HeaderMark" || node.name === "QuoteMark") && state.sliceDoc(end, end + 1) === " ") end++;
        if (end > node.from) builder.add(node.from, end, Decoration.replace({}));
      },
    });
  }
  return builder.finish();
}

export const livePreview = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = hiddenMarks(view, view.hasFocus);
    }
    update(u: ViewUpdate) {
      if (u.docChanged || u.selectionSet || u.viewportChanged || u.focusChanged) {
        this.decorations = hiddenMarks(u.view, u.view.hasFocus);
      }
    }
  },
  { decorations: (v) => v.decorations },
);

// titleLine styles a page's first line with text as its title (#137), as
// the page's heading reads, whatever marks it is written with.
export const titleLine = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = titleOf(view.state);
    }
    update(u: ViewUpdate) {
      if (u.docChanged) this.decorations = titleOf(u.state);
    }
  },
  { decorations: (v) => v.decorations },
);

function titleOf(state: EditorState): DecorationSet {
  for (let n = 1; n <= state.doc.lines; n++) {
    const line = state.doc.line(n);
    if (line.text.trim() === "") continue;
    return Decoration.set([Decoration.line({ class: "cm-md-title" }).range(line.from)]);
  }
  return Decoration.none;
}

// markdownStyle is how each part of the markdown looks as it is written.
export const markdownStyle = HighlightStyle.define([
  { tag: tags.heading1, fontSize: "1.5em", fontWeight: "700", lineHeight: "1.3" },
  { tag: tags.heading2, fontSize: "1.3em", fontWeight: "650", lineHeight: "1.3" },
  { tag: tags.heading3, fontSize: "1.15em", fontWeight: "600" },
  { tag: [tags.heading4, tags.heading5, tags.heading6], fontWeight: "600" },
  { tag: tags.strong, fontWeight: "700" },
  { tag: tags.emphasis, fontStyle: "italic" },
  { tag: tags.strikethrough, textDecoration: "line-through" },
  { tag: tags.link, color: "var(--primary)", textDecoration: "underline", textUnderlineOffset: "2px" },
  { tag: tags.url, color: "var(--muted-foreground)" },
  { tag: tags.monospace, fontFamily: "var(--font-mono, ui-monospace, monospace)", fontSize: "0.9em" },
  { tag: tags.quote, color: "var(--muted-foreground)", fontStyle: "italic" },
  { tag: [tags.processingInstruction, tags.meta, tags.contentSeparator], color: "var(--muted-foreground)" },
]);

// editorTheme fits the editor to the app's inputs: their font, no outline
// of its own (the frame draws focus), inline code on a tint.
export const editorTheme = EditorView.theme({
  "&": { fontSize: "inherit", backgroundColor: "transparent" },
  "&.cm-focused": { outline: "none" },
  ".cm-scroller": { fontFamily: "inherit", lineHeight: "inherit", overflow: "auto" },
  ".cm-content": { padding: "0", caretColor: "var(--foreground)" },
  ".cm-line": { padding: "0" },
  ".cm-cursor": { borderLeftColor: "var(--foreground)" },
  ".cm-md-title": {
    fontSize: "1.9em",
    fontWeight: "650",
    lineHeight: "1.2",
    letterSpacing: "-0.02em",
    paddingBottom: "0.4em",
  },
  ".cm-md-bullet": { color: "var(--muted-foreground)", padding: "0 0.15em" },
  "&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection": {
    backgroundColor: "color-mix(in oklab, var(--primary) 28%, transparent)",
  },
});
