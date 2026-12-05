import { describe, expect, it } from "vitest";
import { feedExcerpt, keepLineBreaks, pageBody, pagePreview, pageTitle, shownPages } from "@/lib/note-page";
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

describe("feedExcerpt", () => {
  it("shows a page up to the limit whole", () => {
    expect(feedExcerpt("Title\nbody", 10)).toEqual({ text: "Title\nbody", cut: false });
  });

  it("cuts a longer page at a line break near the limit, ending in …", () => {
    const text = `${"a".repeat(90)}\n${"b".repeat(20)}`;
    expect(feedExcerpt(text, 100)).toEqual({ text: `${"a".repeat(90)}…`, cut: true });
  });

  it("cuts at a word break when no line break is near", () => {
    const text = `${"w ".repeat(50)}tail`;
    const { text: shown, cut } = feedExcerpt(text, 101);
    expect(cut).toBe(true);
    expect(shown.endsWith("w…")).toBe(true);
  });

  it("counts characters, not UTF-16 units", () => {
    expect(feedExcerpt("😀".repeat(10), 10).cut).toBe(false);
  });

  it("closes a code fence it cuts inside", () => {
    const text = `Title\n\n\`\`\`\n${"x\n".repeat(60)}\`\`\``;
    expect(feedExcerpt(text, 50).text).toMatch(/\n```\n\n…$/);
  });
});
