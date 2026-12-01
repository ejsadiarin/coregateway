import { describe, expect, it } from "vitest";
import { saveStatus } from "@/pages/dashboard/draw/save-status";

describe("saveStatus", () => {
  it("says Saved, keeping the revision for the tooltip", () => {
    expect(saveStatus("saved", "", 7)).toEqual({ label: "Saved", short: "Saved", tooltip: "Saved · revision 7" });
  });

  it("says Saving while a save is on its way", () => {
    expect(saveStatus("saving", "", 7)).toEqual({ label: "Saving…", short: "Saving…", tooltip: "Saving…" });
  });

  it("keeps waiting and failed wording, shortened for a phone", () => {
    expect(saveStatus("waiting", "", 7)).toEqual({
      label: "Waiting to send · kept on this device",
      short: "Waiting to send",
      tooltip: "Waiting to send · kept on this device",
    });
    expect(saveStatus("failed", "the board was deleted", 7)).toEqual({
      label: "Couldn't save: the board was deleted",
      short: "Couldn't save",
      tooltip: "Couldn't save: the board was deleted",
    });
  });
});
