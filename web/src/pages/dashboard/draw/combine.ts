import { reconcileElements } from "@excalidraw/excalidraw";
import { mergeSnapshots } from "./scene-merge";

// combineScenes merges two saved snapshots of a board element by element
// with Excalidraw's reconcile, local's elements winning ties. Kept apart
// from the canvas component, and loaded only with the editor.
export const combineScenes = (local: unknown, remote: unknown, remoteVersion: number) =>
  mergeSnapshots(local, remote, remoteVersion, (l, r) =>
    reconcileElements(
      l as Parameters<typeof reconcileElements>[0],
      r as unknown as Parameters<typeof reconcileElements>[1],
      {} as Parameters<typeof reconcileElements>[2],
    ),
  );
