import { describe, expect, it } from "vitest";
import { otherLast, pushRecent } from "@/pages/dashboard/draw/palette-catalog";

describe("pushRecent", () => {
  it("puts the newest insert first", () => {
    expect(pushRecent([{ kind: "icon", id: "a" }], { kind: "shape", id: "rectangle" })).toEqual([
      { kind: "shape", id: "rectangle" },
      { kind: "icon", id: "a" },
    ]);
  });

  it("moves an item used again to the front instead of repeating it", () => {
    const list = [
      { kind: "icon" as const, id: "a" },
      { kind: "icon" as const, id: "b" },
    ];
    expect(pushRecent(list, { kind: "icon", id: "b" })).toEqual([
      { kind: "icon", id: "b" },
      { kind: "icon", id: "a" },
    ]);
  });

  it("keeps the last eight", () => {
    const list = Array.from({ length: 8 }, (_, i) => ({ kind: "icon" as const, id: `i${i}` }));
    const next = pushRecent(list, { kind: "icon", id: "new" });
    expect(next).toHaveLength(8);
    expect(next[0].id).toBe("new");
    expect(next.at(-1)?.id).toBe("i6");
  });
});

describe("otherLast", () => {
  it("moves the Other group to the end, keeping the rest in order", () => {
    expect(otherLast(["Other", "Compute", "Storage"])).toEqual(["Compute", "Storage", "Other"]);
    expect(otherLast(["Compute", "Storage"])).toEqual(["Compute", "Storage"]);
  });
});
