import { describe, expect, it } from "vitest";
import {
  frontAsText,
  frontFromText,
  frontProblem,
  frontWithDate,
  frontWithTags,
  pageDate,
  pageTags,
  postedWith,
} from "@/lib/page-front";

const zone = "Asia/Manila";
const posted_at = "2026-12-29T10:09:42.000Z"; // 18:09 in Manila
const now = new Date("2026-12-30T00:00:00.000Z");

describe("a page's properties", () => {
  it("are its posted date and no tags while it has none", () => {
    expect(pageDate({ posted_at }, zone)).toBe("2026-12-29T18:09");
    expect(pageTags({ front: "" })).toEqual([]);
    expect(pageTags({})).toEqual([]);
    expect(frontAsText({ front: "", posted_at }, zone)).toBe("date: 2026-12-29T18:09\ntags: []");
  });

  it("take a tag without a date, so the page stays where it is to the second", () => {
    const front = frontWithTags("", ["AI", "Reading"]);
    expect(front).toBe("tags:\n  - AI\n  - Reading");
    expect(pageTags({ front })).toEqual(["AI", "Reading"]);
    expect(postedWith({ front: "", posted_at }, front, zone, now)).toBe(posted_at);
  });

  it("move the page with a new date, never past now", () => {
    const front = frontWithDate("mood: good\ntags: [AI]", "2026-01-05T07:30");
    expect(front).toBe("mood: good\ntags: [AI]\ndate: 2026-01-05T7:30");
    expect(pageDate({ front, posted_at }, zone)).toBe("2026-01-05T07:30");
    expect(postedWith({ front: "", posted_at }, front, zone, now)).toBe("2026-01-04T23:30:00.000Z");
    expect(postedWith({ front: "", posted_at }, "date: 2999-01-01", zone, now)).toBe(now.toISOString());
    // The date it already has keeps its seconds.
    expect(postedWith({ front: "", posted_at }, "date: 2026-12-29T18:09", zone, now)).toBe(posted_at);
  });

  it("are kept as coreban keeps them, and refused as it would", () => {
    expect(frontFromText("core_id: x\r\ncreated: y\r\nmood: good\r\n\n")).toBe("mood: good");
    expect(frontFromText("  ")).toBe("");
    expect(frontProblem("a: 1\n---\nb: 2")).toMatch(/---/);
    expect(frontProblem("a: ---")).toBe("");
    expect(frontProblem("x".repeat(10_001))).toMatch(/10,000/);
  });
});
