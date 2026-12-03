import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { NoteMarkdown } from "@/components/markdown/note-markdown";

const html = (text: string) => renderToStaticMarkup(<NoteMarkdown text={text} />);

describe("NoteMarkdown", () => {
  it("keeps each written line on its own line", () => {
    expect(html("Define\nProject Charter")).toContain("Define<br/>");
  });

  it("renders a table, a task list and a bare link", () => {
    const out = html("| a | b |\n|---|---|\n| 1 | 2 |\n\n- [x] done\n\nsee https://example.com");
    expect(out).toContain("<table>");
    expect(out).toContain("<td>2</td>");
    expect(out).toMatch(/<input[^>]*checked/);
    expect(out).toContain('href="https://example.com"');
    expect(out).toContain('target="_blank"');
  });

  it("leaves raw HTML as text", () => {
    const out = html("<script>alert(1)</script> <b>x</b>");
    expect(out).not.toContain("<script>");
    expect(out).not.toContain("<b>");
  });
});
