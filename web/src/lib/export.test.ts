import { describe, expect, it } from "vitest";
import { ExportFileError, isExportOnly, missingLabel, readExportFile } from "./export";

describe("readExportFile", () => {
  it("lists a bundle's parts, known ones first", () => {
    const parts = readExportFile(
      JSON.stringify({
        format: "coregateway.export",
        version: 1,
        parts: { garden: { format: "coregateway.garden", version: 3 }, budget: { format: "coregateway.budget", version: 1 } },
      }),
    );
    expect(parts).toEqual([
      { name: "budget", format: "coregateway.budget", version: 1, known: true },
      { name: "garden", format: "coregateway.garden", version: 3, known: false },
    ]);
  });

  it("marks the account part export-only", () => {
    expect(isExportOnly("account")).toBe(true);
    expect(isExportOnly("budget")).toBe(false);
  });

  it("reads one part's own file", () => {
    expect(readExportFile(JSON.stringify({ format: "coregateway.budget", version: 1, data: {} }))).toEqual([
      { name: "budget", format: "coregateway.budget", version: 1, known: true },
    ]);
  });

  it("reads an unversioned budget export as version 0", () => {
    expect(readExportFile(JSON.stringify({ expenses: [], tags: [] }))).toEqual([
      { name: "budget", format: "coregateway.budget", version: 0, known: true },
    ]);
  });

  it.each([
    ["not json", "This file isn't JSON."],
    ["[]", "This file isn't an export."],
    [JSON.stringify({ hello: "world" }), "This file isn't an export."],
    [JSON.stringify({ format: "coregateway.export", version: 1, parts: {} }), "This export has no parts."],
    [JSON.stringify({ format: "something.else" }), "This file is a something.else file, not an export."],
  ])("refuses %s", (text, message) => {
    expect(() => readExportFile(text)).toThrow(ExportFileError);
    expect(() => readExportFile(text)).toThrow(message);
  });
});

describe("openExportFile", () => {
  it("spots an encrypted export, whose parts the gateway lists once opened", async () => {
    const { openExportFile } = await import("./export");
    const file = new Blob(["age-encryption.org/v1\n-> scrypt abc 18\n..."]);
    const opened = await openExportFile(file);
    expect(opened.encrypted).toBe(true);
    expect(opened.parts).toEqual([]);
    expect(opened.body).toBe(file);
  });

  it("offers the preferences part", () => {
    expect(readExportFile(JSON.stringify({ format: "coregateway.preferences", version: 1, data: {} }))).toEqual([
      { name: "preferences", format: "coregateway.preferences", version: 1, known: true },
    ]);
  });
});

describe("missingLabel", () => {
  it("names a file by its name, or its kind, and its note's day", () => {
    const note_date = "2026-11-27T12:00:00Z";
    expect(missingLabel({ id: "1", kind: "video", name: "beach.mp4", note_date })).toBe("beach.mp4, in a note of Nov 27, 2026");
    expect(missingLabel({ id: "1", kind: "image", note_date })).toBe("A photo, in a note of Nov 27, 2026");
  });
});
