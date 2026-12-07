import { describe, expect, it } from "vitest";
import { fromBase64Url } from "@/lib/web-push";

describe("fromBase64Url", () => {
  it("decodes coreban's unpadded base64url key into applicationServerKey bytes", () => {
    const bytes = Uint8Array.from({ length: 65 }, (_, i) => (i * 37 + 4) % 256);
    const b64url = btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    expect(b64url).toMatch(/[-_]/);
    expect(Array.from(fromBase64Url(b64url))).toEqual(Array.from(bytes));
  });
});
