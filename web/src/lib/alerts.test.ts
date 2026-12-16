import { describe, expect, it } from "vitest";
import { coreAddress, quietText } from "@/lib/alerts";

describe("coreAddress", () => {
  it("is where the app runs", () => {
    expect(coreAddress("https://core.example.com")).toBe("https://core.example.com");
    expect(coreAddress("http://100.64.0.1:3000")).toBe("http://100.64.0.1:3000");
  });
  it("is never an address only this machine can open", () => {
    for (const origin of ["http://localhost:3000", "http://127.0.0.1:3000", "http://[::1]:3000", "null"]) {
      expect(coreAddress(origin)).toBeNull();
    }
  });
});

describe("quietText", () => {
  it("names the hours only while they are on", () => {
    expect(quietText({ on: true, start: "23:00", end: "07:00" })).toContain("From 23:00 to 07:00");
    expect(quietText({ on: false, start: "23:00", end: "07:00" })).not.toContain("23:00");
  });
});
