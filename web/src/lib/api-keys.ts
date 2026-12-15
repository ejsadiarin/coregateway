import type { ApiKey, ScopeCatalog, ScopeLevel } from "@/types/api";

// A level per service, or "none" for a service the key can't reach.
export type LevelChoice = ScopeLevel | "none";

// The scopes a key gets for these choices, taken from the gateway's own
// catalog so the page never builds a scope Create refuses. Full admin
// covers every service, so it stands alone.
export function scopesFor(catalog: ScopeCatalog, levels: Record<string, LevelChoice>, fullAdmin: boolean): string[] {
  if (fullAdmin) return [catalog.admin];
  const out: string[] = [];
  for (const svc of catalog.services) {
    const choice = levels[svc.name] ?? "none";
    if (choice === "none") continue;
    const level = svc.levels.find((l) => l.level === choice);
    if (level) out.push(...level.scopes);
  }
  return out;
}

export type Expiry = "never" | "30d" | "90d" | "1y";

export const expiryLabels: Record<Expiry, string> = {
  never: "Never",
  "30d": "30 days",
  "90d": "90 days",
  "1y": "1 year",
};

// expiresAt is when a key made now with this expiry stops working, or
// undefined for one that never does.
export function expiresAt(expiry: Expiry, now: Date): string | undefined {
  const d = new Date(now);
  switch (expiry) {
    case "never":
      return undefined;
    case "30d":
      d.setDate(d.getDate() + 30);
      break;
    case "90d":
      d.setDate(d.getDate() + 90);
      break;
    case "1y":
      d.setFullYear(d.getFullYear() + 1);
      break;
  }
  return d.toISOString();
}

export type KeyState = "active" | "expired" | "revoked";

export function keyState(key: ApiKey, now: Date): KeyState {
  if (key.revoked_at) return "revoked";
  if (key.expires_at && new Date(key.expires_at) <= now) return "expired";
  return "active";
}

// scopeLabel reads a scope the way the page names things: "Kanban: read"
// for `coreban:read`, "Full admin" for `admin`. A scope for a service no
// longer in the catalog keeps its raw name.
export function scopeLabel(catalog: ScopeCatalog | undefined, scope: string): string {
  if (scope === (catalog?.admin ?? "admin")) return "Full admin";
  const [svc, op] = scope.split(":");
  const known = catalog?.services.find((s) => s.name === svc);
  return known && op ? `${known.label}: ${op}` : scope;
}
