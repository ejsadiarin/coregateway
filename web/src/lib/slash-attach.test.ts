import { describe, expect, it } from "vitest";
import { slashWord } from "@/lib/slash-attach";

describe("slashWord", () => {
  it("opens on a / at the start of a line or after a space, and follows its words", () => {
    expect(slashWord("/")).toBe("");
    expect(slashWord("see this /")).toBe("");
    expect(slashWord("/Att")).toBe("att");
    expect(slashWord("- /video")).toBe("video");
  });

  it("stays out of words, addresses, paths and anything else", () => {
    for (const t of ["and/or", "https://", "/etc", "/ ", "a /home/", ""]) expect(slashWord(t)).toBeNull();
  });
});
