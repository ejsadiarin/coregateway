import { describe, expect, it } from "vitest";
import { dictationError, joinHeard } from "@/hooks/use-dictation";

describe("joinHeard", () => {
  it("joins what was heard into one run of words", () => {
    expect(joinHeard(["buy milk", " and eggs ", "", "  then  call mom"])).toBe("buy milk and eggs then call mom");
    expect(joinHeard([])).toBe("");
  });
});

describe("dictationError", () => {
  it("says why dictation stopped, and nothing when it simply ended", () => {
    expect(dictationError("not-allowed")).toMatch(/microphone is blocked/);
    expect(dictationError("network")).toMatch(/connection/);
    expect(dictationError("no-speech")).toBeNull();
    expect(dictationError("aborted")).toBeNull();
  });
});
