import { describe, it, expect } from "vitest";
import { MAX_PREVIEW_BYTES, previewFor } from "@/pages/dashboard/draw/preview";
import { SNAPSHOT_VERSION } from "@/lib/snapshot-version";
import type { LoadedScene } from "@/pages/dashboard/draw/engine";

const rect = (id: string, isDeleted = false) => ({ id, type: "rectangle", isDeleted, x: 0, y: 0, width: 10, height: 10 });
const snapshot = (...elements: unknown[]) => ({ elements, appState: { viewBackgroundColor: "#ffffff" } });
const png = (bytes: number[]) => new Blob([new Uint8Array(bytes)], { type: "image/png" });

describe("previewFor", () => {
  it("is empty for a board with nothing drawn, so its preview clears", async () => {
    const render = async () => png([1]);
    expect(await previewFor(snapshot(), SNAPSHOT_VERSION, render)).toBe("");
    expect(await previewFor(snapshot(rect("a", true)), SNAPSHOT_VERSION, render)).toBe("");
    expect(await previewFor({}, SNAPSHOT_VERSION, render)).toBe("");
  });

  it("renders only what is still drawn, as base64 PNG", async () => {
    let drawn: LoadedScene | undefined;
    const render = async (scene: LoadedScene) => {
      drawn = scene;
      return png([0x89, 0x50, 0x4e, 0x47]);
    };
    expect(await previewFor(snapshot(rect("a"), rect("gone", true)), SNAPSHOT_VERSION, render)).toBe("iVBORw==");
    expect(drawn?.elements.map((e) => e.id)).toEqual(["a"]);
  });

  it("clears the preview when it can't be made, or made small, rather than keep an older one", async () => {
    const fails = async (): Promise<Blob> => {
      throw new Error("no canvas");
    };
    expect(await previewFor(snapshot(rect("a")), SNAPSHOT_VERSION, fails)).toBe("");
    const huge = async () => new Blob([new Uint8Array(MAX_PREVIEW_BYTES + 1)], { type: "image/png" });
    expect(await previewFor(snapshot(rect("a")), SNAPSHOT_VERSION, huge)).toBe("");
  });
});
