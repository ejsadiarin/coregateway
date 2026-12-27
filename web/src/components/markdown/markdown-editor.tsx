import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { syntaxHighlighting } from "@codemirror/language";
import { Annotation, Compartment, EditorState, Prec } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import { editorTheme, livePreview, markdownStyle } from "@/lib/markdown-live";
import { type Embed, embedsExtension, finishUpload, setEmbeds, startUpload } from "@/lib/markdown-embeds";
import { embedOn } from "@/lib/page-attachments";
import { slashAttach } from "@/lib/slash-attach";
import { applyVimrc, vimExtension } from "@/lib/vim-mode";
import { cn } from "@/lib/utils";

// MarkdownEditor is where notes are written (#136): markdown shown as it
// will read, its marks only on the line being edited (lib/markdown-live).
// It is controlled like a textarea: value in, onChange out.

export interface MarkdownEditorHandle {
  focus: () => void;
  // Focuses the editor with the cursor before its first character.
  focusStart: () => void;
  // Where a picked file's line goes: below the cursor's line, or on it
  // when it is empty.
  fileSpot: () => number;
  // Marks pos as where an uploading file's line goes; finishUpload puts
  // its text there (on a line of its own), or with null just unmarks it.
  startUpload: (pos: number, label: string) => string;
  finishUpload: (id: string, text: string | null) => void;
  // Starts putting dictated words at the cursor, over any selection: each
  // update replaces what the last one put there, so words heard so far can
  // be corrected as more are heard. Typing elsewhere meanwhile is kept.
  dictate: () => Dictation | null;
}

export interface Dictation {
  update: (text: string) => void;
}

// Marks the editor's own dictation changes, which move its range rather
// than being mapped through it.
const dictated = Annotation.define<boolean>();

// lineSpot is where a file put on the line holding pos goes: on that line
// when it is empty, else just below it.
function lineSpot(v: EditorView, pos: number): number {
  const line = v.state.doc.lineAt(pos);
  return line.length === 0 ? line.from : line.to;
}

// writeBelow puts the cursor at the end of the text, on a new line when the
// last one is an image or video, for a tap in the space under it all
// (coregateway#259).
function writeBelow(v: EditorView) {
  const end = v.state.doc.length;
  const below = embedOn(v.state.doc.lineAt(end).text) !== null;
  v.dispatch({
    ...(below && { changes: { from: end, insert: "\n" }, userEvent: "input" }),
    selection: { anchor: end + (below ? 1 : 0) },
    scrollIntoView: true,
  });
  v.focus();
}

interface Props {
  value: string;
  onChange: (value: string) => void;
  // Its accessible name, like a textarea's label.
  label: string;
  placeholder?: string;
  // Runs on a key press before the editor's own keys; true when it handled
  // the press (Enter sending a note, Escape leaving an edit).
  onKey?: (e: KeyboardEvent) => boolean;
  // The on-screen keyboard's Enter label.
  enterKeyHint?: "enter" | "send";
  autoFocus?: boolean;
  // Classes for the frame, which looks like the app's text inputs.
  className?: string;
  // Classes for the text area inside the frame (its height, mostly).
  contentClassName?: string;
  onPaste?: (e: ClipboardEvent) => void;
  // page: no frame, with space under the text to tap and write on, and / to
  // attach, for a page (#137) or a journal entry (#177), whose titles have
  // their own box. plain: no frame and nothing else, as tall as its text, for
  // a box that draws its own (the Feed's, which pads it px-3 py-2). field (the
  // default) looks like a text input.
  variant?: "field" | "plain" | "page";
  readOnly?: boolean;
  onBlur?: () => void;
  // Files pasted or dropped in, and where their lines go (coregateway#166):
  // at the cursor for a paste, on the line dropped on for a drop.
  onFiles?: (files: File[], at: number) => void;
  // Opens a file picker: / in the text offers it (coregateway#261).
  onAttach?: () => void;
  // The attachments an embed on a line of its own shows, by lowercased
  // file name.
  embeds?: Map<string, Embed>;
  // Vim keys (coregateway#168), with the mappings vimrc's lines make.
  vimKeys?: boolean;
  vimrc?: string;
}

export const MarkdownEditor = forwardRef<MarkdownEditorHandle, Props>(function MarkdownEditor(
  {
    value,
    onChange,
    label,
    placeholder,
    onKey,
    enterKeyHint,
    autoFocus,
    className,
    contentClassName,
    onPaste,
    variant = "field",
    readOnly = false,
    onBlur,
    onFiles,
    onAttach,
    embeds,
    vimKeys = false,
    vimrc = "",
  },
  ref,
) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  // The latest callbacks, read by the editor made once.
  const latest = useRef({ onChange, onKey, onPaste, onBlur, onFiles, onAttach });
  useEffect(() => {
    latest.current = { onChange, onKey, onPaste, onBlur, onFiles, onAttach };
  });
  const editable = useRef(new Compartment());
  const vimMode = useRef(new Compartment());
  // What the editor has sent out through onChange and not yet seen come
  // back as value, oldest first. A slow parent renders a beat behind the
  // typing, so a value can be one of these, older than the text now in the
  // editor; it mustn't replace that text and drop what came since.
  const sent = useRef<string[]>([]);
  // Where dictated words currently sit, while dictating.
  const dictation = useRef<{ from: number; to: number } | null>(null);

  useImperativeHandle(ref, () => ({
    focus: () => {
      const v = view.current;
      if (!v) return;
      v.focus();
      v.dispatch({ selection: { anchor: v.state.doc.length } });
    },
    focusStart: () => {
      const v = view.current;
      if (!v) return;
      v.focus();
      v.dispatch({ selection: { anchor: 0 } });
    },
    fileSpot: () => {
      const v = view.current;
      return v ? lineSpot(v, v.state.selection.main.head) : 0;
    },
    startUpload: (pos, label) => (view.current ? startUpload(view.current, pos, label) : ""),
    finishUpload: (id, text) => {
      if (view.current) finishUpload(view.current, id, text);
    },
    dictate: () => {
      const v = view.current;
      if (!v) return null;
      const sel = v.state.selection.main;
      const range = { from: sel.from, to: sel.to };
      dictation.current = range;
      return {
        update: (words) => {
          const cur = view.current;
          if (!cur || dictation.current !== range) return;
          const before = range.from > 0 ? cur.state.doc.sliceString(range.from - 1, range.from) : "";
          const insert = words && before && !/\s/.test(before) ? ` ${words}` : words;
          cur.dispatch({
            changes: { from: range.from, to: range.to, insert },
            selection: { anchor: range.from + insert.length },
            annotations: dictated.of(true),
            scrollIntoView: true,
          });
          range.to = range.from + insert.length;
        },
      };
    },
  }));

  useEffect(() => {
    const v = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: value,
        extensions: [
          // First, so Vim sees a key before the editor's own keymaps.
          vimMode.current.of(vimKeys ? vimExtension() : []),
          Prec.highest(
            EditorView.domEventHandlers({
              keydown: (e) => {
                if (latest.current.onKey?.(e)) {
                  e.preventDefault();
                  return true;
                }
                return false;
              },
              blur: () => {
                latest.current.onBlur?.();
                return false;
              },
              paste: (e, v) => {
                latest.current.onPaste?.(e);
                if (e.defaultPrevented) return true;
                const files = Array.from(e.clipboardData?.files ?? []);
                const take = latest.current.onFiles;
                if (!take || files.length === 0) return false;
                e.preventDefault();
                take(files, v.state.selection.main.head);
                return true;
              },
              dragover: (e) => {
                if (!latest.current.onFiles || !e.dataTransfer?.types.includes("Files")) return false;
                e.preventDefault();
                e.dataTransfer.dropEffect = "copy";
                return true;
              },
              drop: (e, v) => {
                const files = Array.from(e.dataTransfer?.files ?? []);
                const take = latest.current.onFiles;
                if (!take || files.length === 0) return false;
                e.preventDefault();
                const pos = v.posAtCoords({ x: e.clientX, y: e.clientY }) ?? v.state.doc.length;
                take(files, lineSpot(v, pos));
                return true;
              },
            }),
          ),
          history(),
          markdown({ base: markdownLanguage }),
          keymap.of([...defaultKeymap, ...historyKeymap]),
          syntaxHighlighting(markdownStyle),
          livePreview,
          embedsExtension,
          ...(variant === "page"
            ? [
                slashAttach(() => latest.current.onAttach),
                // On click, after the browser's own tap has opened the
                // phone's keyboard. A drag that selected text is let be.
                EditorView.domEventHandlers({
                  click: (e, v) => {
                    if (v.state.readOnly || e.shiftKey || !v.state.selection.main.empty) return false;
                    const last = v.lineBlockAt(v.state.doc.length);
                    if (e.clientY <= v.documentTop + last.bottom * v.scaleY) return false;
                    writeBelow(v);
                    return true;
                  },
                }),
              ]
            : []),
          editable.current.of([EditorState.readOnly.of(readOnly), EditorView.editable.of(!readOnly)]),
          editorTheme,
          EditorView.lineWrapping,
          EditorView.contentAttributes.of({
            "aria-label": label,
            "aria-multiline": "true",
            ...(enterKeyHint && { enterkeyhint: enterKeyHint }),
          }),
          EditorView.updateListener.of((u) => {
            if (!u.docChanged) return;
            const d = dictation.current;
            if (d && !u.transactions.some((t) => t.annotation(dictated))) {
              d.from = u.changes.mapPos(d.from, -1);
              d.to = Math.max(d.from, u.changes.mapPos(d.to, 1));
            }
            const text = u.state.doc.toString();
            sent.current.push(text);
            latest.current.onChange(text);
          }),
        ],
      }),
    });
    view.current = v;
    if (autoFocus) {
      v.focus();
      v.dispatch({ selection: { anchor: v.state.doc.length } });
    }
    return () => {
      v.destroy();
      view.current = null;
    };
    // Made once; value, label and hint follow below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A value set from outside (sent, cleared, a draft brought back) replaces
  // the text. One the editor sent itself is only the parent catching up.
  useEffect(() => {
    const v = view.current;
    if (!v) return;
    const echo = sent.current.lastIndexOf(value);
    if (echo !== -1) {
      sent.current = sent.current.slice(echo + 1);
      return;
    }
    sent.current = [];
    if (v.state.doc.toString() === value) return;
    v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: value }, selection: { anchor: value.length } });
  }, [value]);

  useEffect(() => {
    view.current?.dispatch({ effects: setEmbeds.of(embeds ?? new Map()) });
  }, [embeds]);

  useEffect(() => {
    const v = view.current;
    if (!v) return;
    v.dispatch({ effects: vimMode.current.reconfigure(vimKeys ? vimExtension() : []) });
    if (vimKeys) applyVimrc(v, vimrc);
  }, [vimKeys, vimrc]);

  useEffect(() => {
    view.current?.dispatch({
      effects: editable.current.reconfigure([EditorState.readOnly.of(readOnly), EditorView.editable.of(!readOnly)]),
    });
  }, [readOnly]);

  useEffect(() => {
    const el = view.current?.contentDOM;
    if (!el) return;
    el.setAttribute("aria-label", label);
    if (enterKeyHint) el.setAttribute("enterkeyhint", enterKeyHint);
  }, [label, enterKeyHint]);

  return (
    <div
      className={cn(
        "relative w-full min-w-0 cursor-text",
        variant === "field" &&
          "rounded-md border border-input bg-input-background px-3 py-2 text-base leading-relaxed transition-[color,box-shadow] focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50 dark:bg-input/30 md:text-sm",
        className,
      )}
      onClick={(e) => {
        // A click on the frame's padding still puts the cursor in the text.
        if (e.target === e.currentTarget) view.current?.focus();
      }}
    >
      {/* The placeholder sits over the text rather than in it, so an empty
          editor reads as empty. */}
      {!value && placeholder && (
        <span
          aria-hidden
          className={cn(
            "pointer-events-none absolute text-muted-foreground",
            { field: "left-3 top-2", plain: "left-3 top-2 md:top-1.5", page: "left-0 top-0" }[variant],
          )}
        >
          {placeholder}
        </span>
      )}
      <div
        ref={host}
        className={cn(
          "[&_.cm-editor]:h-full",
          // CodeMirror's own style sets no padding, unlayered: the ! wins.
          variant === "page" && "[&_.cm-content]:min-h-[75vh] [&_.cm-content]:pb-[50vh]!",
          contentClassName,
        )}
      />
    </div>
  );
});
