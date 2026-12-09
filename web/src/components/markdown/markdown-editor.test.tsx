// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { EditorView } from "@codemirror/view";
import { afterEach, describe, expect, it } from "vitest";
import { MarkdownEditor } from "./markdown-editor";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// A parent that renders behind the typing, as a slow page does on a phone:
// what the editor sends waits in sent until the test lets the parent have it.
let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

function mount() {
  const sent: string[] = [];
  let set: (v: string) => void = () => {};
  function Parent() {
    const [value, setValue] = useState("");
    set = setValue;
    return <MarkdownEditor value={value} onChange={(v) => sent.push(v)} label="Note" />;
  }
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root.render(<Parent />));
  const view = EditorView.findFromDOM(host.querySelector(".cm-editor") as HTMLElement)!;
  const type = (s: string) => view.dispatch({ changes: { from: view.state.doc.length, insert: s } });
  // catchUp lets the parent render what the editor sent, oldest first.
  const catchUp = () => {
    while (sent.length) {
      const v = sent.shift()!;
      act(() => set(v));
    }
  };
  return { view, type, sent, set: (v: string) => act(() => set(v)), catchUp };
}

describe("MarkdownEditor", () => {
  it("keeps what was typed while the parent is a beat behind", () => {
    const { view, type, catchUp } = mount();
    type("a");
    type("b");
    type("c");
    catchUp();
    expect(view.state.doc.toString()).toBe("abc");
  });

  it("still takes a value set from outside", () => {
    const { view, type, catchUp, set } = mount();
    type("hello");
    catchUp();
    set("");
    expect(view.state.doc.toString()).toBe("");
    set("a draft");
    expect(view.state.doc.toString()).toBe("a draft");
  });
});
