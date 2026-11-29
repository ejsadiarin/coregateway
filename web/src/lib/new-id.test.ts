import { describe, expect, it } from "vitest";
import { newId } from "@/lib/new-id";

const v4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe("newId", () => {
  it("uses randomUUID where the origin has it", () => {
    expect(newId({ randomUUID: () => "11111111-1111-4111-8111-111111111111", getRandomValues: crypto.getRandomValues.bind(crypto) })).toBe(
      "11111111-1111-4111-8111-111111111111",
    );
  });

  it("builds a v4 UUID on a plain http origin, where randomUUID is missing", () => {
    const insecure = { getRandomValues: crypto.getRandomValues.bind(crypto) };
    const ids = new Set(Array.from({ length: 200 }, () => newId(insecure)));
    expect(ids.size).toBe(200);
    for (const id of ids) expect(id).toMatch(v4);
  });

  it("is never the nil UUID, which the services refuse", () => {
    const zeros = { getRandomValues: <T extends ArrayBufferView | null>(a: T) => a };
    expect(newId(zeros)).toBe("00000000-0000-4000-8000-000000000000");
  });
});
