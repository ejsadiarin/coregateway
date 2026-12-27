import { describe, expect, it } from "vitest";
import { splitPage, withBody, withTitle } from "@/lib/page-text";

describe("splitPage", () => {
  it("is the first line, and everything under it as written", () => {
    expect(splitPage("Trip\n\nPack\n- socks")).toMatchObject({ title: "Trip", body: "\nPack\n- socks" });
    expect(splitPage("Trip")).toMatchObject({ title: "Trip", body: "" });
  });

  it("shows a heading or a bold line without its marks, and other text as it is", () => {
    expect(splitPage("# Weekly plan\nbody").title).toBe("Weekly plan");
    expect(splitPage("**ITPLANN**\nbody").title).toBe("ITPLANN");
    expect(splitPage("3. my_file *draft*").title).toBe("3. my_file *draft*");
  });

  it("has no title while it is Untitled page, or starts with a picture or code", () => {
    expect(splitPage("Untitled page\nwords")).toMatchObject({ title: "", body: "words" });
    expect(splitPage("![](attachments/a.webp)\nwords")).toMatchObject({ title: "", body: "![](attachments/a.webp)\nwords" });
    expect(splitPage("")).toMatchObject({ title: "", body: "" });
  });
});

describe("withBody", () => {
  it("leaves the title line as written", () => {
    expect(withBody("# Plan\nold", "new")).toBe("# Plan\nnew");
    expect(withBody("**Plan**\nold", "")).toBe("**Plan**");
  });

  it("keeps content written before a title as content", () => {
    for (const start of ["Untitled page", ""]) {
      const text = withBody(start, "words first");
      expect(text).toBe("Untitled page\nwords first");
      expect(splitPage(text)).toMatchObject({ title: "", body: "words first" });
    }
  });
});

describe("withTitle", () => {
  it("changes only the title, keeping a heading's marks once", () => {
    expect(withTitle("Trip\n\nPack", "Trip 2")).toBe("Trip 2\n\nPack");
    expect(withTitle("# Plan\nbody", "Plans")).toBe("# Plans\nbody");
    expect(withTitle("# Plan\nbody", "# Plans")).toBe("# Plans\nbody");
  });

  it("never lets the content become the title", () => {
    expect(withTitle("Trip\nPack", "")).toBe("Untitled page\nPack");
    expect(withTitle("Trip\nPack", "  ")).toBe("Untitled page\nPack");
    expect(withTitle("![](attachments/a.webp)", "Photo")).toBe("Photo\n![](attachments/a.webp)");
  });
});
