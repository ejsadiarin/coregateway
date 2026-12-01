import type { SaveState } from "@/pages/dashboard/draw/sync";

// saveStatus words a board's save state for the editor's top bar (#110):
// "Saved" plainly, with the revision kept for the tooltip; phones get the
// shorter form in the same fixed slot.
export function saveStatus(
  state: SaveState,
  failure: string,
  revision: number,
): { label: string; short: string; tooltip: string } {
  switch (state) {
    case "saving":
      return { label: "Saving…", short: "Saving…", tooltip: "Saving…" };
    case "waiting": {
      const label = "Waiting to send · kept on this device";
      return { label, short: "Waiting to send", tooltip: label };
    }
    case "failed": {
      const label = `Couldn't save: ${failure}`;
      return { label, short: "Couldn't save", tooltip: label };
    }
    default:
      return { label: "Saved", short: "Saved", tooltip: `Saved · revision ${revision}` };
  }
}
