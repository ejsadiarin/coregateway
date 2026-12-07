// Service worker: offline app shell, network-only API.
// - Page loads go to the network first, so a deploy shows up on the next
//   open; offline, any route gets the cached shell (the SPA routes itself).
// - /assets/ is content-hashed: cache first, it never changes.
// - Everything else same-origin, and Google Fonts: cached copy at once,
//   refreshed in the background.
// Bump VERSION to drop every cached file (old hashed assets pile up until then).
const VERSION = "core-v5";
const FONT_ORIGINS = ["https://fonts.googleapis.com", "https://fonts.gstatic.com"];
// Files shared from another app, waiting for the Feed to pick them up.
// Kept apart from VERSION so an update never drops them.
const SHARED = "core-shared-files";
const APP_SHELL = [
  "/",
  "/index.html",
  "/manifest.webmanifest",
  "/icon.svg",
  "/icon-192.png",
  "/apple-touch-icon.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(VERSION)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== VERSION && k !== SHARED).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

// A share from another app (manifest share_target) arrives as a multipart
// POST. Its files wait in the SHARED cache, replacing any an earlier share
// left unposted, and the app opens /share with the text in the query and
// files=<id> marking the waiting files (src/lib/shared-files.ts reads
// them back).
async function takeShare(request) {
  const query = new URLSearchParams();
  let form;
  try {
    form = await request.formData();
  } catch {
    query.set("failed", "unreadable");
    return Response.redirect(`/share?${query}`, 303);
  }
  for (const name of ["title", "text", "url"]) {
    const value = form.get(name);
    if (typeof value === "string" && value.trim()) query.set(name, value);
  }
  // An empty part with no name is a file input left blank; an empty file
  // with a name is kept, so the Feed refuses it as the picker would.
  const files = form.getAll("files").filter((f) => typeof f !== "string" && (f.name || f.size > 0));
  if (files.length > 0) {
    try {
      query.set("files", await keepFiles(files));
    } catch {
      // Too big to keep (storage full): the text still goes through.
      query.set("failed", "files");
    }
  }
  return Response.redirect(`/share?${query}`, 303);
}

// keepFiles stores a share's files and says under which id.
async function keepFiles(files) {
  const id = crypto.randomUUID();
  await caches.delete(SHARED);
  const cache = await caches.open(SHARED);
  await Promise.all(
    files.map((f, i) =>
      cache.put(
        `/shared-files/${id}/${i}`,
        new Response(f, {
          headers: { "Content-Type": f.type || "application/octet-stream", "X-Filename": encodeURIComponent(f.name) },
        }),
      ),
    ),
  );
  return id;
}

function cachePut(request, res) {
  // Opaque (no-cors) font responses report status 0 but are fine to keep.
  if (res.ok || res.type === "opaque") {
    const copy = res.clone();
    caches.open(VERSION).then((c) => c.put(request, copy));
  }
  return res;
}

function networkFirstPage(request) {
  return fetch(request)
    .then((res) => {
      if (res.ok) cachePut("/index.html", res.clone());
      return res;
    })
    .catch(() => caches.match("/index.html").then((hit) => hit || Response.error()));
}

function cacheFirst(request) {
  return caches.match(request).then((hit) => hit || fetch(request).then((res) => cachePut(request, res)));
}

function staleWhileRevalidate(event) {
  const { request } = event;
  return caches.match(request).then((hit) => {
    const net = fetch(request)
      .then((res) => cachePut(request, res))
      .catch(() => hit || Response.error());
    if (hit) {
      event.waitUntil(net.catch(() => {}));
      return hit;
    }
    return net;
  });
}

// Background Sync for the Outbox queue (ADR-0009; the page's side is
// src/contexts/outbox-context.tsx and its rules src/lib/outbox.ts). Where
// the browser has it (Chrome on Android), what was queued sends after the
// app has closed. Only the signed-in account's items send, in the order
// they were made, an item waiting for another still queued holds, and the
// page's Web Lock keeps a tab and this worker from sending at once. A note
// with photos or videos (files) is more than one request (reserve, upload,
// post): this worker leaves it, and what waits for it, to the next tab,
// as it does a board save (tab_only), which merges scenes on 409.
const OUTBOX_DB = "core-outbox";
const OUTBOX_STORE = "items";
const OUTBOX_LOCK = "core-outbox";

function outboxDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(OUTBOX_DB);
    req.onupgradeneeded = () => req.result.createObjectStore(OUTBOX_STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function outboxDo(db, mode, f) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(OUTBOX_STORE, mode);
    const req = f(tx.objectStore(OUTBOX_STORE));
    tx.oncomplete = () => resolve(req && req.result);
    tx.onerror = () => reject(tx.error);
  });
}

const outboxOrder = (a, b) => (a.made_at < b.made_at ? -1 : a.made_at > b.made_at ? 1 : a.seq - b.seq);

async function sendOutbox() {
  const db = await outboxDb();
  try {
    const current = await outboxDo(db, "readonly", (s) => s.get("current-account"));
    if (!current) return;
    for (;;) {
      const all = (await outboxDo(db, "readonly", (s) => s.getAll())).filter(
        (v) => v && typeof v === "object" && v.kind && v.account === current,
      );
      const queued = new Set(all.map((i) => i.id));
      const next = all
        .filter(
          (i) =>
            i.state === "waiting" &&
            !i.tab_only &&
            !(i.files && i.files.length) &&
            !i.after.some((id) => queued.has(id)),
        )
        .sort(outboxOrder)[0];
      if (!next) return;
      let res;
      try {
        res = await fetch(next.path, {
          method: next.method,
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify(next.body),
        });
      } catch {
        // Offline again: the browser retries the sync later.
        throw new Error("network");
      }
      if (res.status === 401) return;
      if (res.status === 408 || res.status === 429 || res.status >= 500) throw new Error("retry");
      // A delete of something already gone has done its job; a record's
      // note kept from the Feed (409) is left as it is.
      const done =
        (next.method === "DELETE" && res.status === 404) ||
        (next.kind === "record-note-delete" && (res.status === 404 || res.status === 409));
      if (res.ok || done) {
        // Only if it wasn't replaced by a newer one meanwhile (a board's title).
        await outboxDo(db, "readwrite", (s) => {
          const req = s.get(next.key);
          req.onsuccess = () => {
            const kept = req.result;
            if (kept && kept.made_at === next.made_at && kept.seq === next.seq) s.delete(next.key);
          };
          return req;
        });
      } else {
        const body = await res.json().catch(() => null);
        const reason =
          body && typeof body.error === "string" && body.error.trim()
            ? body.error
            : `The service refused it (error ${res.status}).`;
        const { retry_at: _, ...rest } = next;
        // Discarded in a tab meanwhile: it stays gone.
        await outboxDo(db, "readwrite", (s) => {
          const req = s.get(next.key);
          req.onsuccess = () => {
            const kept = req.result;
            if (kept && kept.made_at === next.made_at && kept.seq === next.seq) {
              s.put({ ...rest, state: "refused", reason, status: res.status }, next.key);
            }
          };
          return req;
        });
      }
      const pages = await self.clients.matchAll({ type: "window" });
      pages.forEach((c) => c.postMessage("changed"));
    }
  } finally {
    db.close();
  }
}

self.addEventListener("sync", (event) => {
  if (event.tag !== "core-outbox") return;
  const locks = self.navigator && self.navigator.locks;
  event.waitUntil(
    locks ? locks.request(OUTBOX_LOCK, { ifAvailable: true }, (lock) => lock && sendOutbox()) : sendOutbox(),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method === "POST" && url.origin === self.location.origin && url.pathname === "/share") {
    event.respondWith(takeShare(request));
    return;
  }
  if (request.method !== "GET") return;
  if (FONT_ORIGINS.includes(url.origin)) {
    event.respondWith(staleWhileRevalidate(event));
    return;
  }
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api")) return; // auth API: never cache
  // A share (manifest share_target) carries its content in the query:
  // never cache one, but open the app offline so it can say so and retry.
  if (url.pathname === "/share") {
    event.respondWith(fetch(request).catch(() => caches.match("/index.html")));
    return;
  }
  if (request.mode === "navigate") {
    event.respondWith(networkFirstPage(request));
    return;
  }
  if (url.pathname.startsWith("/assets/")) {
    event.respondWith(cacheFirst(request));
    return;
  }
  event.respondWith(staleWhileRevalidate(event));
});

// Web Push (coreban#56): coreban sends each Kanban reminder to every device
// the owner turned on (src/lib/web-push.ts), and this shows it as a CORE
// notification. The payload is coreban's push.Payload: title, body, tag
// (one per reminder, so a newer one replaces it), url (the reminder's card,
// else the reminders), and the reminder's ids.
self.addEventListener("push", (event) => {
  let p = {};
  try {
    p = event.data ? event.data.json() : {};
  } catch {
    p = { body: event.data ? event.data.text() : "" };
  }
  event.waitUntil(
    self.registration.showNotification(p.title || "Reminder", {
      body: p.body || "",
      tag: p.tag || undefined,
      // A replaced reminder still alerts, as a new one would.
      renotify: Boolean(p.tag),
      icon: "/icon-192.png",
      timestamp: Date.now(),
      data: { url: p.url || "/dashboard/kanban/reminders" },
    }),
  );
});

// A tap opens the reminder's card: in a CORE window already open if there
// is one, else a new one.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL((event.notification.data && event.notification.data.url) || "/dashboard/kanban/reminders", self.location.origin);
  if (url.origin !== self.location.origin) return;
  event.waitUntil(
    (async () => {
      const pages = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const page = pages.find((c) => new URL(c.url).origin === self.location.origin);
      if (page) {
        await page.focus();
        if ("navigate" in page) return page.navigate(url.href).catch(() => self.clients.openWindow(url.href));
        return undefined;
      }
      return self.clients.openWindow(url.href);
    })(),
  );
});

// The browser renewed this device's subscription (Firefox does, now and
// then): subscribe again with coreban's key and tell coreban, with this
// device's session. coreban forgets the old one when its service answers
// 410. Signed out, it waits for the next visit to Settings.
self.addEventListener("pushsubscriptionchange", (event) => {
  event.waitUntil(
    (async () => {
      const old = event.oldSubscription;
      const sub =
        event.newSubscription ||
        (old && old.options.applicationServerKey
          ? await self.registration.pushManager.subscribe({
              userVisibleOnly: true,
              applicationServerKey: old.options.applicationServerKey,
            })
          : null);
      if (!sub) return;
      await fetch("/api/coreban/push/devices", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(sub.toJSON()),
      }).catch(() => {});
    })(),
  );
});
