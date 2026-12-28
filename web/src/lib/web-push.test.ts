import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fromBase64Url, rememberPush, renewPush, signOutOfPush } from "@/lib/web-push";

describe("fromBase64Url", () => {
  it("decodes coreban's unpadded base64url key into applicationServerKey bytes", () => {
    const bytes = Uint8Array.from({ length: 65 }, (_, i) => (i * 37 + 4) % 256);
    const b64url = btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    expect(b64url).toMatch(/[-_]/);
    expect(Array.from(fromBase64Url(b64url))).toEqual(Array.from(bytes));
  });
});

describe("keeping push on (coregateway#278)", () => {
  const sub = { endpoint: "https://push.example/1", toJSON: () => ({ endpoint: "https://push.example/1" }), unsubscribe: vi.fn(async () => true) };
  let current: typeof sub | null;
  const subscribe = vi.fn(async () => (current = sub));
  const calls: string[] = [];
  const store = new Map<string, string>();

  beforeEach(() => {
    current = sub;
    calls.length = 0;
    store.clear();
    sub.unsubscribe.mockClear();
    subscribe.mockClear();
    const pushManager = { getSubscription: async () => current, subscribe };
    vi.stubGlobal("navigator", { userAgent: "x", platform: "x", maxTouchPoints: 0, serviceWorker: { getRegistration: async () => ({ pushManager }) } });
    vi.stubGlobal("window", { PushManager: class {}, Notification: class {} });
    vi.stubGlobal("Notification", { permission: "granted" });
    vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) });
    vi.stubGlobal("fetch", async (_: string, init?: { method?: string }) => {
      calls.push(init?.method ?? "GET");
      return { ok: true, json: async () => ({ public_key: "AAAA" }) };
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("tells coreban of this device again each time CORE opens", async () => {
    await renewPush("me");
    expect(calls).toEqual(["PUT"]);
  });

  it("subscribes again when the browser lost it, but never without having been on", async () => {
    current = null;
    await renewPush("me");
    expect(subscribe).not.toHaveBeenCalled();
    rememberPush("me");
    await renewPush("me");
    expect(subscribe).toHaveBeenCalledOnce();
    expect(calls).toEqual(["GET", "PUT"]);
  });

  it("leaves another account's device alone, and one not allowed", async () => {
    rememberPush("someone else");
    await renewPush("me");
    vi.stubGlobal("Notification", { permission: "default" });
    rememberPush("me");
    await renewPush("me");
    expect(calls).toEqual([]);
  });

  it("keeps push on when signing out fails, and drops it once it worked", async () => {
    rememberPush("me");
    await expect(signOutOfPush(async () => Promise.reject(new Error("Logout failed")))).rejects.toThrow("Logout failed");
    expect(calls).toEqual(["DELETE", "PUT"]);
    expect(sub.unsubscribe).not.toHaveBeenCalled();
    expect(store.size).toBe(1);
    await signOutOfPush(async () => {});
    expect(sub.unsubscribe).toHaveBeenCalledOnce();
    expect(store.size).toBe(0);
  });
});
