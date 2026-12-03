import { describe, expect, it } from "vitest";
import { keepLineBreaks, pageBody, pagePreview, pageTitle, shownPages } from "@/lib/note-page";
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
