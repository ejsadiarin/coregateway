import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { syntaxHighlighting } from "@codemirror/language";
import { Compartment, EditorState, Prec } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import { editorTheme, livePreview, markdownStyle, titleLine } from "@/lib/markdown-live";
import { type Embed, embedsExtension, finishUpload, setEmbeds, startUpload } from "@/lib/markdown-embeds";
import { vim } from "@replit/codemirror-vim";
import { applyVimrc, vimTheme } from "@/lib/vim-mode";
import { cn } from "@/lib/utils";

// MarkdownEditor is where notes are written (#136): markdown shown as it
// will read, its marks only on the line being edited (lib/markdown-live).
// It is controlled like a textarea: value in, onChange out.

export interface MarkdownEditorHandle {
  focus: () => void;
  // Focuses the editor with all its text selected, to type over.
  selectAll: () => void;
  // Where a picked file's line goes: below the cursor's line, or on it
  // when it is empty.
  fileSpot: () => number;
  // Marks pos as where an uploading file's line goes; finishUpload puts
  // its text there (on a line of its own), or with null just unmarks it.
  startUpload: (pos: number, label: string) => string;
  finishUpload: (id: string, text: string | null) => void;
}

// lineSpot is where a file put on the line holding pos goes: on that line
// when it is empty, else just below it.
function lineSpot(v: EditorView, pos: number): number {
  const line = v.state.doc.lineAt(pos);
  return line.length === 0 ? line.from : line.to;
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
  // page: no frame, the first line styled as the title, for a page edited
  // in place (#137). plain: no frame and no title line, for a journal
  // entry, whose title is its name (#177). field (the default) looks like a
  // text input.
  variant?: "field" | "page" | "plain";
  readOnly?: boolean;
  onBlur?: () => void;
  // Files pasted or dropped in, and where their lines go (coregateway#166):
  // at the cursor for a paste, on the line dropped on for a drop.
  onFiles?: (files: File[], at: number) => void;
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
    embeds,
    vimKeys = false,
    vimrc = "",
  },
  ref,
) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  // The latest callbacks, read by the editor made once.
  const latest = useRef({ onChange, onKey, onPaste, onBlur, onFiles });
  useEffect(() => {
    latest.current = { onChange, onKey, onPaste, onBlur, onFiles };
  });
  const editable = useRef(new Compartment());
  const vimMode = useRef(new Compartment());
  // What the editor has sent out through onChange and not yet seen come
  // back as value, oldest first. A slow parent renders a beat behind the
  // typing, so a value can be one of these, older than the text now in the
  // editor; it mustn't replace that text and drop what came since.
  const sent = useRef<string[]>([]);

  useImperativeHandle(ref, () => ({
    focus: () => {
      const v = view.current;
      if (!v) return;
      v.focus();
      v.dispatch({ selection: { anchor: v.state.doc.length } });
    },
    selectAll: () => {
      const v = view.current;
      if (!v) return;
      v.focus();
      v.dispatch({ selection: { anchor: 0, head: v.state.doc.length } });
    },
    fileSpot: () => {
      const v = view.current;
      return v ? lineSpot(v, v.state.selection.main.head) : 0;
    },
    startUpload: (pos, label) => (view.current ? startUpload(view.current, pos, label) : ""),
    finishUpload: (id, text) => {
      if (view.current) finishUpload(view.current, id, text);
    },
  }));

  useEffect(() => {
    const v = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: value,
        extensions: [
          // First, so Vim sees a key before the editor's own keymaps.
          vimMode.current.of(vimKeys ? [vim({ status: true }), vimTheme] : []),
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
          ...(variant === "page" ? [titleLine] : []),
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
    v.dispatch({ effects: vimMode.current.reconfigure(vimKeys ? [vim({ status: true }), vimTheme] : []) });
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
        <span aria-hidden className="pointer-events-none absolute left-3 top-2 text-muted-foreground">
          {placeholder}
        </span>
      )}
      <div ref={host} className={cn("[&_.cm-editor]:h-full", contentClassName)} />
    </div>
  );
});
