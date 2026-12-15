import { describe, expect, it } from "vitest";
import type { ApiKey, ScopeCatalog } from "@/types/api";
import { expiresAt, keyState, scopeLabel, scopesFor } from "./api-keys";

const catalog: ScopeCatalog = {
  admin: "admin",
  services: ["corefinance:Finance", "coreban:Kanban"].map((s) => {
    const [name, label] = s.split(":");
    return {
      name,
      label,
      levels: [
        { level: "read", scopes: [`${name}:read`] },
        { level: "write", scopes: [`${name}:read`, `${name}:write`] },
        { level: "admin", scopes: [`${name}:admin`] },
      ],
    };
  }),
};

describe("scopesFor", () => {
  it("takes each chosen level's scopes from the catalog", () => {
    expect(scopesFor(catalog, { corefinance: "read", coreban: "write" }, false)).toEqual([
      "corefinance:read",
      "coreban:read",
      "coreban:write",
    ]);
  });

  it("leaves out services set to none or not chosen", () => {
    expect(scopesFor(catalog, { coreban: "admin", corefinance: "none" }, false)).toEqual(["coreban:admin"]);
    expect(scopesFor(catalog, {}, false)).toEqual([]);
  });

  it("is just admin when full admin is on", () => {
    expect(scopesFor(catalog, { coreban: "read" }, true)).toEqual(["admin"]);
  });
});

describe("expiresAt", () => {
  const now = new Date("2026-12-15T10:00:00Z");
  it("adds the chosen time", () => {
    expect(expiresAt("never", now)).toBeUndefined();
    expect(expiresAt("30d", now)).toBe("2027-01-14T10:00:00.000Z");
    expect(expiresAt("1y", now)).toBe("2027-12-15T10:00:00.000Z");
  });
});

describe("keyState", () => {
  const base: ApiKey = { id: "1", key_prefix: "cgw_live_", label: "x", scopes: [], created_at: "2026-01-01T00:00:00Z" };
  const now = new Date("2026-12-15T00:00:00Z");
  it("tells revoked, expired and active apart", () => {
    expect(keyState(base, now)).toBe("active");
    expect(keyState({ ...base, expires_at: "2026-12-01T00:00:00Z" }, now)).toBe("expired");
    expect(keyState({ ...base, expires_at: "2027-01-01T00:00:00Z" }, now)).toBe("active");
    expect(keyState({ ...base, expires_at: "2026-12-01T00:00:00Z", revoked_at: "2026-11-01T00:00:00Z" }, now)).toBe("revoked");
  });
});

describe("scopeLabel", () => {
  it("names scopes the way the page does", () => {
    expect(scopeLabel(catalog, "admin")).toBe("Full admin");
    expect(scopeLabel(catalog, "coreban:read")).toBe("Kanban: read");
    expect(scopeLabel(catalog, "corereminder:read")).toBe("corereminder:read");
  });
});
