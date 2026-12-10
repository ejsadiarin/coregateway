import { describe, expect, it } from "vitest";
import { attachmentName, embedOn, embedText, fileTitle, insertion, linkedNames, linkTarget, sized } from "./page-attachments";

const at = new Date(2026, 11, 10, 10, 15, 0);

describe("attachmentName", () => {
  it("names an image or video after its page and the time", () => {
    expect(attachmentName({ kind: "image", contentType: "image/webp", name: "IMG_0001.jpg" }, "Trip plan", at)).toBe(
      "Trip plan 20261210-101500.webp",
    );
    expect(attachmentName({ kind: "video", contentType: "video/quicktime", name: "clip.mov" }, "Trip plan", at)).toBe(
      "Trip plan 20261210-101500.mov",
    );
    expect(attachmentName({ kind: "image", contentType: "image/gif", name: "x.gif" }, "Trip plan", at)).toBe(
      "Trip plan 20261210-101500.gif",
    );
  });

  it("keeps a document's own name", () => {
    expect(attachmentName({ kind: "file", contentType: "application/pdf", name: "Invoice (final).pdf" }, "Bills", at)).toBe(
      "Invoice (final).pdf",
    );
  });
});

describe("fileTitle", () => {
  it("takes out what a file name or a wiki link can't hold", () => {
    expect(fileTitle("[20261210] P&G 2027 - Internship / Role: Discussion?")).toBe(
      "20261210 P&G 2027 - Internship Role Discussion",
    );
    expect(fileTitle("a#b^c|d")).toBe("a b c d");
  });

  it("falls back for a title with nothing left", () => {
    expect(fileTitle("///")).toBe("Untitled");
    expect(fileTitle("...")).toBe("Untitled");
  });

  it("keeps a long title short", () => {
    expect(fileTitle("x".repeat(300))).toHaveLength(100);
  });
});

describe("links", () => {
  it("escapes a name in the attachments folder", () => {
    expect(linkTarget("Trip plan 20261210-101500.webp")).toBe("attachments/Trip%20plan%2020261210-101500.webp");
    expect(linkTarget("a (1).pdf")).toBe("attachments/a%20%281%29.pdf");
  });

  it("embeds media and links a document", () => {
    expect(embedText("image", "a b.webp")).toBe("![](attachments/a%20b.webp)");
    expect(embedText("file", "[x] report.pdf")).toBe("[x report.pdf](attachments/%5Bx%5D%20report.pdf)");
  });

  it("reads back every name a page links, as the vault worker does", () => {
    const text = [
      "![](attachments/Trip%20plan%2020261210-101500.webp)",
      "[Invoice.pdf](attachments/Invoice.pdf)",
      "![[Pasted image 1.png]]",
      "![[sub/clip.mp4|300]]",
      "[site](https://example.com/x.png)",
      "[top](#heading)",
    ].join("\n");
    expect([...linkedNames(text)].sort()).toEqual(
      ["clip.mp4", "invoice.pdf", "pasted image 1.png", "trip plan 20261210-101500.webp"].sort(),
    );
  });

  it("finds an embed only on a line of its own", () => {
    expect(embedOn("  ![](attachments/A%20b.webp) ")).toEqual({ name: "a b.webp" });
    expect(embedOn("![[Pasted image 1.png]]")).toEqual({ name: "pasted image 1.png" });
    expect(embedOn("see ![](attachments/a.webp)")).toBeNull();
    expect(embedOn("[a.pdf](attachments/a.pdf)")).toBeNull();
    expect(embedOn("![](https://example.com/a.png)")).toBeNull();
  });
});

describe("insertion", () => {
  const line = "![](attachments/a.webp)";
  it("puts the line on its own wherever it lands", () => {
    expect(insertion("", 0, line)).toBe(line);
    expect(insertion("one\ntwo", 3, line)).toBe(`\n${line}`);
    expect(insertion("one\ntwo", 4, line)).toBe(`${line}\n`);
    expect(insertion("one\n\ntwo", 4, line)).toBe(line);
    expect(insertion("onetwo", 3, line)).toBe(`\n${line}\n`);
    expect(insertion("one", 3, line)).toBe(`\n${line}`);
  });
});

describe("sizes", () => {
  it("reads a size as Obsidian writes one", () => {
    expect(embedOn("![|300](attachments/a.webp)")).toEqual({ name: "a.webp", width: 300 });
    expect(embedOn("![A view|640x480](attachments/a.webp)")).toEqual({ name: "a.webp", width: 640, height: 480 });
    expect(embedOn("![[a.png|250]]")).toEqual({ name: "a.png", width: 250 });
    expect(embedOn("![300](attachments/a.webp)")).toEqual({ name: "a.webp" });
  });

  it("writes a size into the embed, or takes it out", () => {
    expect(sized("![](attachments/a.webp)", 300.4)).toBe("![|300](attachments/a.webp)");
    expect(sized("![|300](attachments/a.webp)", 420)).toBe("![|420](attachments/a.webp)");
    expect(sized("![A view|640x480](attachments/a.webp)", 200)).toBe("![A view|200](attachments/a.webp)");
    expect(sized("![|300](attachments/a.webp)", null)).toBe("![](attachments/a.webp)");
    expect(sized("  ![[a.png|250]]", 120)).toBe("  ![[a.png|120]]");
    expect(sized("text", 120)).toBe("text");
  });
});
