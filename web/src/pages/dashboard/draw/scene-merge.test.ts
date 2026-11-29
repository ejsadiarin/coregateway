import { describe, expect, it } from "vitest";
import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import { SNAPSHOT_VERSION } from "@/lib/snapshot-version";
import { mergeSnapshots, sendBoardSave, type BoardSaveBody, type Reconcile } from "./scene-merge";
import { sceneToSnapshot } from "./engine";

// Excalidraw's reconcileElements rule (0.18, data/reconcile.ts), which the
// app passes in: the later version of each element wins, a tie goes to
// the lower versionNonce, and an element only one side has is kept. The
// real one also orders by fractional index; these elements have none.
const reconcile: Reconcile = (local, remote) => {
  const mine = new Map(local.map((e) => [e.id, e]));
  const out: ExcalidrawElement[] = [];
  const added = new Set<string>();
  for (const r of remote) {
    const l = mine.get(r.id);
    const keepLocal = l && (l.version > r.version || (l.version === r.version && l.versionNonce <= r.versionNonce));
    out.push(keepLocal ? l! : r);
    added.add(r.id);
  }
  for (const l of local) if (!added.has(l.id)) out.push(l);
  return out;
};

const el = (id: string, version = 1, over: Partial<ExcalidrawElement> = {}) =>
  ({ id, type: "rectangle", version, versionNonce: 1, isDeleted: false, ...over }) as ExcalidrawElement;

const snap = (elements: ExcalidrawElement[], viewBackgroundColor = "#111111") => ({
  elements,
  appState: { viewBackgroundColor, gridSize: 20, gridModeEnabled: false },
});

const ids = (s: unknown) => (s as { elements: ExcalidrawElement[] }).elements.map((e) => e.id);

describe("sceneToSnapshot", () => {
  it("keeps deleted elements, so a deletion survives a merge", () => {
    const s = sceneToSnapshot([el("a"), el("b", 2, { isDeleted: true })], {});
    expect(s.elements.map((e) => [e.id, e.isDeleted])).toEqual([
      ["a", false],
      ["b", true],
    ]);
  });
});

describe("mergeSnapshots", () => {
  it("keeps what each device drew", () => {
    const merged = mergeSnapshots(
      snap([el("base"), el("phone")]),
      snap([el("base"), el("laptop")]),
      SNAPSHOT_VERSION,
      reconcile,
    );
    expect(ids(merged).sort()).toEqual(["base", "laptop", "phone"]);
  });

  it("keeps the later version of a shape changed on both", () => {
    const merged = mergeSnapshots(
      snap([el("a", 3, { strokeColor: "red" })]),
      snap([el("a", 5, { strokeColor: "blue" })]),
      SNAPSHOT_VERSION,
      reconcile,
    ) as { elements: ExcalidrawElement[] };
    expect(merged.elements).toHaveLength(1);
    expect(merged.elements[0].strokeColor).toBe("blue");
  });

  it("keeps a deletion made on this device", () => {
    const merged = mergeSnapshots(
      snap([el("a", 2, { isDeleted: true })]),
      snap([el("a", 1), el("b")]),
      SNAPSHOT_VERSION,
      reconcile,
    ) as { elements: ExcalidrawElement[] };
    expect(merged.elements.find((e) => e.id === "a")?.isDeleted).toBe(true);
    expect(ids(merged)).toContain("b");
  });

  it("keeps this device's view settings", () => {
    const merged = mergeSnapshots(snap([el("a")], "#222222"), snap([el("b")], "#ffffff"), SNAPSHOT_VERSION, reconcile);
    expect((merged as { appState: { viewBackgroundColor: string } }).appState.viewBackgroundColor).toBe("#222222");
  });

  it("takes the board's scene whole when it is of another snapshot version", () => {
    const local = snap([el("a")]);
    expect(mergeSnapshots(local, { store: {} }, SNAPSHOT_VERSION - 1, reconcile)).toBe(local);
    expect(mergeSnapshots(local, {}, SNAPSHOT_VERSION, reconcile)).toBe(local);
  });
});

describe("sendBoardSave", () => {
  const body: BoardSaveBody = {
    snapshot: snap([el("phone")]),
    snapshot_version: SNAPSHOT_VERSION,
    doc: "# notes",
    revision: 3,
    edited_at: "2026-11-29T01:00:00.000Z",
  };
  const board = (revision: number, elements: ExcalidrawElement[]) => ({
    id: "b1",
    revision,
    snapshot: snap(elements),
    snapshot_version: SNAPSHOT_VERSION,
  });

  // A fake coredraw: answers each save with the next status given and
  // each read with the next board.
  function fake(puts: number[], gets: { status: number; body?: unknown }[]) {
    const sent: BoardSaveBody[] = [];
    return {
      sent,
      io: {
        put: async (b: BoardSaveBody) => {
          sent.push(b);
          const status = puts.shift()!;
          return { status, body: status === 200 ? { ...board(b.revision + 1, []), snapshot: b.snapshot } : null };
        },
        get: async () => gets.shift()!,
        reconcile,
      },
    };
  }

  it("saves as it is when the revision still stands", async () => {
    const f = fake([200], []);
    const r = await sendBoardSave(body, f.io);
    expect(r).toMatchObject({ status: 200, merged: false });
    expect(f.sent).toEqual([body]);
  });

  it("on an old revision, reads the board, merges, and saves against its revision", async () => {
    const f = fake([409, 200], [{ status: 200, body: board(7, [el("laptop")]) }]);
    const r = await sendBoardSave(body, f.io);
    expect(r).toMatchObject({ status: 200, merged: true });
    expect(f.sent[1].revision).toBe(7);
    expect(ids(f.sent[1].snapshot).sort()).toEqual(["laptop", "phone"]);
    // The doc and its edit time go as they were: coredraw keeps the later.
    expect(f.sent[1]).toMatchObject({ doc: "# notes", edited_at: body.edited_at });
  });

  it("merges again when the board moves on meanwhile", async () => {
    const f = fake(
      [409, 409, 200],
      [
        { status: 200, body: board(7, [el("laptop")]) },
        { status: 200, body: board(8, [el("laptop"), el("tablet")]) },
      ],
    );
    const r = await sendBoardSave(body, f.io);
    expect(r.status).toBe(200);
    expect(f.sent[2].revision).toBe(8);
    expect(ids(f.sent[2].snapshot).sort()).toEqual(["laptop", "phone", "tablet"]);
  });

  it("gives up for now after a few tries, to try again later", async () => {
    const f = fake(
      [409, 409, 409, 409, 409, 409],
      Array.from({ length: 6 }, (_, i) => ({ status: 200, body: board(10 + i, []) })),
    );
    const r = await sendBoardSave(body, f.io, 3);
    expect(r.status).toBeUndefined();
    expect(f.sent).toHaveLength(3);
  });

  it("passes a deleted board's 404 on", async () => {
    const r = await sendBoardSave(body, fake([404], []).io);
    expect(r.status).toBe(404);
  });

  it("passes on a read that fails", async () => {
    const r = await sendBoardSave(body, fake([409], [{ status: 503 }]).io);
    expect(r.status).toBe(503);
  });
});
