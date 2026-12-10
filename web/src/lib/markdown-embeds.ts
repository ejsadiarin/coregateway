import { type EditorState, type Extension, type Range, StateEffect, StateField } from "@codemirror/state";
import { Decoration, type DecorationSet, EditorView, WidgetType } from "@codemirror/view";
import { embedOn, insertion } from "@/lib/page-attachments";

// A page's images and videos in its editor (coregateway#166), as Obsidian
// shows them: a line that only embeds attachments/<name> shows the image
// or video itself, and the embed's text while the cursor is on it, with
// the picture beneath. A file being uploaded shows where it will land, as
// a marker that moves with the text and is never part of it.

// Embed is an attachment the editor can show, found by its file name.
export interface Embed {
  // The file's name as it was given, for the picture's alt text.
  name: string;
  kind: "image" | "video";
  url?: string;
  poster?: string;
}

// setEmbeds hands the editor the page's attachments, by lowercased name.
export const setEmbeds = StateEffect.define<Map<string, Embed>>();

const embeds = StateField.define<Map<string, Embed>>({
  create: () => new Map(),
  update(value, tr) {
    for (const e of tr.effects) if (e.is(setEmbeds)) value = e.value;
    return value;
  },
});

class MediaWidget extends WidgetType {
  constructor(
    readonly name: string,
    readonly embed: Embed,
  ) {
    super();
  }

  // The same picture isn't drawn again when its signed link is renewed.
  eq(other: MediaWidget) {
    return other.name === this.name && other.embed.kind === this.embed.kind && !!other.embed.url === !!this.embed.url;
  }

  toDOM(view: EditorView) {
    const box = document.createElement("div");
    box.className = "cm-embed";
    if (!this.embed.url) {
      box.textContent = this.embed.name;
      box.classList.add("cm-embed-missing");
      return box;
    }
    if (this.embed.kind === "video") {
      const v = document.createElement("video");
      v.src = this.embed.url;
      if (this.embed.poster) v.poster = this.embed.poster;
      v.controls = true;
      v.preload = "metadata";
      v.playsInline = true;
      v.setAttribute("aria-label", this.embed.name);
      box.append(v);
      return box;
    }
    const img = document.createElement("img");
    img.src = this.embed.url;
    img.alt = this.embed.name;
    img.loading = "lazy";
    // A click on the picture puts the cursor on its line, to edit the embed.
    img.addEventListener("mousedown", (e) => {
      e.preventDefault();
      const pos = view.posAtDOM(box);
      view.dispatch({ selection: { anchor: view.state.doc.lineAt(pos).to } });
      view.focus();
    });
    box.append(img);
    return box;
  }

  ignoreEvent() {
    return true;
  }
}

function previews(state: EditorState): DecorationSet {
  const shown = state.field(embeds);
  if (shown.size === 0) return Decoration.none;
  const active = new Set<number>();
  for (const r of state.selection.ranges) {
    for (let n = state.doc.lineAt(r.from).number; n <= state.doc.lineAt(r.to).number; n++) active.add(n);
  }
  const out: Range<Decoration>[] = [];
  for (let n = 1; n <= state.doc.lines; n++) {
    const line = state.doc.line(n);
    if (!line.text.includes("![")) continue;
    const name = embedOn(line.text);
    const embed = name ? shown.get(name) : undefined;
    if (!name || !embed) continue;
    const widget = new MediaWidget(name, embed);
    out.push(
      active.has(n)
        ? Decoration.widget({ widget, block: true, side: 1 }).range(line.to)
        : Decoration.replace({ widget, block: true }).range(line.from, line.to),
    );
  }
  return Decoration.set(out, true);
}

const previewField = StateField.define<DecorationSet>({
  create: previews,
  update(value, tr) {
    if (tr.docChanged || tr.selection || tr.effects.some((e) => e.is(setEmbeds))) return previews(tr.state);
    return value;
  },
  provide: (f) => EditorView.decorations.from(f),
});

// Uploads under way: a marker at the place each file's line will go.
const addPending = StateEffect.define<{ id: string; pos: number; label: string }>();
const removePending = StateEffect.define<string>();

class PendingWidget extends WidgetType {
  constructor(readonly label: string) {
    super();
  }
  eq(other: PendingWidget) {
    return other.label === this.label;
  }
  toDOM() {
    const el = document.createElement("span");
    el.className = "cm-embed-pending";
    el.setAttribute("role", "status");
    el.textContent = `Uploading ${this.label}…`;
    return el;
  }
}

const pendingField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(value, tr) {
    value = value.map(tr.changes);
    for (const e of tr.effects) {
      if (e.is(addPending)) {
        const deco = Decoration.widget({ widget: new PendingWidget(e.value.label), side: 1, id: e.value.id });
        value = value.update({ add: [deco.range(Math.min(e.value.pos, tr.state.doc.length))], sort: true });
      } else if (e.is(removePending)) {
        value = value.update({ filter: (_f, _t, d) => d.spec.id !== e.value });
      }
    }
    return value;
  },
  provide: (f) => EditorView.decorations.from(f),
});

let nextPending = 0;

// startUpload marks pos as where a file's line will go, and answers the
// mark's id for finishUpload.
export function startUpload(view: EditorView, pos: number, label: string): string {
  const id = `upload-${++nextPending}`;
  view.dispatch({ effects: addPending.of({ id, pos, label }) });
  return id;
}

// finishUpload takes a mark away and, given text, puts it on a line of
// its own where the mark had moved to.
export function finishUpload(view: EditorView, id: string, text: string | null) {
  let at: number | null = null;
  for (const cur = view.state.field(pendingField).iter(); cur.value; cur.next()) {
    if (cur.value.spec.id === id) {
      at = cur.from;
      break;
    }
  }
  const effects = removePending.of(id);
  if (at === null || text === null) {
    view.dispatch({ effects });
    return;
  }
  const insert = insertion(view.state.doc.toString(), at, text);
  view.dispatch({ changes: { from: at, insert }, effects });
}

export const embedsExtension: Extension = [
  embeds,
  previewField,
  pendingField,
  EditorView.baseTheme({
    ".cm-embed": { padding: "0.25rem 0" },
    ".cm-embed img, .cm-embed video": {
      display: "block",
      maxWidth: "100%",
      maxHeight: "32rem",
      borderRadius: "0.5rem",
    },
    ".cm-embed img": { cursor: "text" },
    ".cm-embed-missing": { opacity: "0.6", fontSize: "0.875em" },
    ".cm-embed-pending": {
      display: "inline-block",
      margin: "0 0.25rem",
      padding: "0 0.5rem",
      borderRadius: "0.375rem",
      fontSize: "0.8em",
      opacity: "0.75",
      border: "1px dashed currentColor",
    },
  }),
];
