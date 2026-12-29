import { describe, expect, it } from "vitest";
import { keepLineBreaks, pageBody, pagePreview, pageSummary, pageTitle, shownPages } from "@/lib/note-page";
import type { Note } from "@/types/feed";

describe("pageTitle", () => {
  it("is the first line with text, without its markdown marks", () => {
    expect(pageTitle("\n  **ITPLANN**\n\nLean Six Sigma")).toBe("ITPLANN");
    expect(pageTitle("# Weekly plan\nbody")).toBe("Weekly plan");
    expect(pageTitle("- [ ] groceries")).toBe("groceries");
  });

  it("is Untitled page when the note has no text", () => {
    expect(pageTitle("")).toBe("Untitled page");
    expect(pageTitle(" \n **  ** ")).toBe("Untitled page");
  });
});

describe("pagePreview", () => {
  it("is what follows the title as plain lines, blank ones dropped", () => {
    expect(pagePreview("**ITPLANN**\n\nLean Six Sigma\n\n- DMAIC\n  - [ ] *Define*")).toBe(
      "Lean Six Sigma\nDMAIC\nDefine",
    );
  });

  it("is empty when the note is only its title", () => {
    expect(pagePreview("Just a title\n\n")).toBe("");
  });
});

describe("pageBody", () => {
  it("is the text after its title line, as written", () => {
    expect(pageBody("\n**ITPLANN**\n\nLean Six Sigma\n  - nested")).toBe("Lean Six Sigma\n  - nested");
    expect(pageBody("only a title")).toBe("");
  });
});

describe("keepLineBreaks", () => {
  it("keeps each line on its own line, as the Feed shows it", () => {
    expect(keepLineBreaks("Define\nProject Charter\n\nMeasure")).toBe("Define  \nProject Charter\n\nMeasure");
  });

  it("leaves a fenced code block as it is", () => {
    expect(keepLineBreaks("```\na\nb\n```\nc\nd")).toBe("```\na\nb\n```\nc  \nd");
  });
});

describe("shownPages", () => {
  const n = (id: string, over: Partial<Note> = {}): Note => ({
    id,
    text: id,
    link: null,
    archived_at: null,
    page_made_at: "2026-12-01T00:00:00.000Z",
    posted_at: "2026-12-01T00:00:00.000Z",
    origin: "feed",
    created_at: "2026-12-01T00:00:00.000Z",
    updated_at: "2026-12-01T00:00:00.000Z",
    ...over,
  });

  it("lists live pages newest first, across the pages read", () => {
    const read = [
      { notes: [n("b"), n("c"), n("plain", { page_made_at: null })] },
      { notes: [n("a"), n("gone", { archived_at: "2026-12-02T00:00:00.000Z" })] },
    ];
    expect(shownPages(read).map((p) => p.id)).toEqual(["c", "b", "a"]);
  });
});

describe("pageSummary", () => {
  const file = (id: string, kind: "image" | "video" | "file", filename: string) => ({ id, kind, filename, content_type: "", size: 1, url: `u/${id}` });
  const article = [
    "On lamps",
    "",
    "> Ann B (@ann\\_b) · X · 10 Mar 2026 · [Original](https://x.com/ann/status/1)",
    "",
    "![](attachments/On%20lamps%201.mp4)",
    "",
    "## Oil",
    "",
    "See [the oil page](https://a.example/x_y) for **more** on snake_case \\*stars\\*.",
    "",
    "| a | b |",
    "| - | - |",
  ].join("\n");

  it("reads a saved link's source, cover and text apart", () => {
    const got = pageSummary({ text: article, attachments: [file("1", "image", "other.png"), file("2", "video", "On lamps 1.mp4"), file("3", "file", "a.pdf")] });
    expect(got).toMatchObject({ title: "On lamps", source: "Ann B (@ann_b) · X · 10 Mar 2026", minutes: 1, files: 1 });
    expect(got.cover?.id).toBe("2");
    expect(got.preview).toBe("Oil\nSee the oil page for more on snake_case *stars*.\n| a | b |");
  });

  it("does with a page that has only words, and one only a title", () => {
    expect(pageSummary({ text: "Plan\n> a quote\nbody" })).toMatchObject({ source: null, cover: null, preview: "a quote\nbody" });
    expect(pageSummary({ text: "Plan" })).toMatchObject({ preview: "", minutes: 1 });
    expect(pageSummary({ text: `Long\n${"word ".repeat(1100)}` })).toMatchObject({ minutes: 5 });
  });
});
