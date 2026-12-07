// Web Push for reminders (coreban#56): this device can show Kanban reminders
// as CORE notifications. The browser subscribes with coreban's VAPID key and
// coreban sends to that subscription; public/sw.js shows each push. A
// device is one of the owner's notification targets beside their ntfy topic.
import { apiBaseUrl } from "@/lib/api";

const pushUrl = `${apiBaseUrl}/api/coreban/push`;

// PushAvailability is whether this device can take reminders by Web Push:
// - ready: it can (the permission may still need asking).
// - install-first: an iPhone or iPad in the browser; Safari only pushes to
//   CORE added to the Home Screen.
// - blocked: notifications are blocked for CORE in the browser's settings.
// - unsupported: this browser has no Web Push, or no service worker (the
//   dev server registers none).
export type PushAvailability = "ready" | "install-first" | "blocked" | "unsupported";

const isAppleMobile = () =>
  /iPad|iPhone|iPod/.test(navigator.userAgent) ||
  (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

const isStandalone = () =>
  window.matchMedia?.("(display-mode: standalone)").matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

async function registration(): Promise<ServiceWorkerRegistration | undefined> {
  if (!("serviceWorker" in navigator)) return undefined;
  return navigator.serviceWorker.getRegistration();
}

export async function pushAvailability(): Promise<PushAvailability> {
  const supported = "PushManager" in window && "Notification" in window;
  if (!supported) return isAppleMobile() && !isStandalone() ? "install-first" : "unsupported";
  if (!(await registration())) return "unsupported";
  return Notification.permission === "denied" ? "blocked" : "ready";
}

// thisDevice is this browser's push subscription, if it has one.
export async function thisDevice(): Promise<PushSubscription | null> {
  const reg = await registration();
  if (!reg || !("pushManager" in reg)) return null;
  return reg.pushManager.getSubscription();
}

// fromBase64Url turns coreban's public key into applicationServerKey bytes.
export function fromBase64Url(s: string): Uint8Array<ArrayBuffer> {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (s.length % 4)) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function publicKey(): Promise<string> {
  const res = await fetch(pushUrl, { credentials: "include" });
  if (!res.ok) throw new Error(`Couldn't reach coreban (error ${res.status}).`);
  const body = await res.json();
  return body.public_key;
}

// register tells coreban about this device (again: the browser may have
// renewed it, or coreban forgot it), so reminders reach it.
export async function registerDevice(sub: PushSubscription): Promise<void> {
  const res = await fetch(`${pushUrl}/devices`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(sub.toJSON()),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new Error(typeof body?.error === "string" ? body.error : `Couldn't save this device (error ${res.status}).`);
  }
}

// turnOnPush asks for permission (call it from a tap: iOS refuses
// otherwise), subscribes with coreban's key, and registers the device. A
// subscription made with another key (coreban's was replaced) is renewed.
export async function turnOnPush(): Promise<PushSubscription> {
  const reg = await registration();
  if (!reg) throw new Error("This browser can't take notifications from CORE.");
  const permission = await Notification.requestPermission();
  if (permission !== "granted") throw new Error("Notifications weren't allowed. Allow them for CORE in the browser's settings.");
  const key = fromBase64Url(await publicKey());
  let sub = await reg.pushManager.getSubscription();
  if (sub && !sameKey(sub.options.applicationServerKey, key)) {
    await sub.unsubscribe();
    sub = null;
  }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  await registerDevice(sub);
  return sub;
}

function sameKey(a: ArrayBuffer | null, b: Uint8Array): boolean {
  if (!a || a.byteLength !== b.byteLength) return false;
  const view = new Uint8Array(a);
  return view.every((v, i) => v === b[i]);
}

// turnOffPush stops reminders reaching this device: coreban forgets it,
// then the browser drops the subscription. Signing out calls it too, while
// the session still works, so the next account here doesn't get them.
export async function turnOffPush(): Promise<void> {
  const sub = await thisDevice();
  if (!sub) return;
  await fetch(`${pushUrl}/devices?endpoint=${encodeURIComponent(sub.endpoint)}`, {
    method: "DELETE",
    credentials: "include",
  }).catch(() => {});
  await sub.unsubscribe();
}
