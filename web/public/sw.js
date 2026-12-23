// Service worker: offline app shell, network-only API.
// - Page loads go to the network first, so a deploy shows up on the next
//   open; offline, or after PAGE_WAIT_MS on a poor connection, any route
//   gets the cached shell (the SPA routes itself).
// - /assets/ is content-hashed: cache first, it never changes.
// - Everything else same-origin: cached copy at once, refreshed in the
//   background.
// Bump VERSION to drop every cached file (old hashed assets pile up until then).
const VERSION = "core-v6";
const PAGE_WAIT_MS = 2500;
// Files shared from another app, waiting for the Feed to pick them up.
// Kept apart from VERSION so an update never drops them.
const SHARED = "core-shared-files";
// YouTube thumbnails under notes' links (src/lib/link-preview.ts): kept on
// this device only, the newest THUMBS_KEPT, so a preview shows offline.
// Apart from VERSION too, so an update doesn't drop them; signing out does.
const THUMBS = "core-link-thumbs";
const THUMBS_KEPT = 150;
const THUMB_ORIGIN = "https://i.ytimg.com";
const APP_SHELL = [
  "/",
  "/index.html",
  "/manifest.webmanifest",
  "/icon.svg",
  "/icon-192.png",
  "/apple-touch-icon.png",
  "/badge-96.png",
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
        Promise.all(keys.filter((k) => k !== VERSION && k !== SHARED && k !== THUMBS).map((k) => caches.delete(k))),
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

function networkFirstPage(event) {
  const net = fetch(event.request).then((res) => {
    if (res.ok) cachePut("/index.html", res.clone());
    return res;
  });
  const kept = () => caches.match("/index.html");
  // The kept shell goes out if the network is slow; the answer still lands
  // in the cache, so the next open has it.
  event.waitUntil(net.catch(() => {}));
  const slow = new Promise((resolve) => setTimeout(resolve, PAGE_WAIT_MS))
    .then(kept)
    .then((hit) => hit || net);
  return Promise.race([net, slow]).catch(() => kept().then((hit) => hit || Response.error()));
}

// thumbnail answers from the device's copy, or fetches the picture and keeps
// it. Fetched with CORS (YouTube allows it) so the cache holds its real
// size, not an opaque response's padded one. Offline and not kept, the
// picture fails and the page shows the link's words instead.
async function thumbnail(event) {
  const key = event.request.url;
  const cache = await caches.open(THUMBS);
  const hit = await cache.match(key);
  if (hit) return hit;
  const res = await fetch(new Request(key, { mode: "cors", credentials: "omit", referrerPolicy: "no-referrer" }));
  if (res.ok) {
    const copy = res.clone();
    event.waitUntil(
      cache
        .put(key, copy)
        .then(() => cache.keys())
        .then((keys) => Promise.all(keys.slice(0, Math.max(0, keys.length - THUMBS_KEPT)).map((k) => cache.delete(k))))
        .catch(() => {}),
    );
  }
  return res;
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

// sendOutbox sends what it can, and says "signed-out" when it stopped at a
// session that has ended (the queue then waits for that account).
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
      if (res.status === 401) return "signed-out";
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
  if (url.origin === THUMB_ORIGIN && url.pathname.startsWith("/vi/")) {
    event.respondWith(thumbnail(event).catch(() => Response.error()));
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
    event.respondWith(networkFirstPage(event));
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
  // ntfy already rang on this phone: Android stops a vibration when another
  // notification vibrates, so this copy shows without one, or it would cut
  // the long Emergency vibration short. Other systems have no ntfy app ringing.
  const silent = p.alerted === true && /Android/.test(self.navigator.userAgent);
  event.waitUntil(Promise.all([
    tellPages(),
    self.registration.showNotification(p.title || "Reminder", {
      body: p.body || "",
      tag: p.tag || undefined,
      // A replaced reminder still alerts, as a new one would.
      renotify: Boolean(p.tag) && !silent,
      silent,
      icon: "/icon-192.png",
      // The status bar's small icon: Android draws it white from the
      // alpha, so it is CORE's mark alone (without it, a generic bell).
      badge: "/badge-96.png",
      timestamp: Date.now(),
      // An emergency stays until dismissed, where the browser allows it.
      requireInteraction: p.level === "emergency",
      // Snooze, and Done for a reminder on a card (coreban#57). Android
      // shows up to two; iOS shows none, so a tap there just opens it.
      // A test alert, a quest message or one about money has no reminder
      // to act on.
      actions: p.test || p.quests || p.money
        ? []
        : [
            { action: "snooze", title: "Snooze 10m" },
            ...(p.card_id && p.done_column_id ? [{ action: "done", title: "Done" }] : []),
          ],
      data: { ...p, url: p.url || "/dashboard/kanban/reminders" },
    }),
  ]));
});

// tellPages has every open page read what's new at once, so the message just
// pushed opens as the pop-up there (coregateway#212).
async function tellPages() {
  const pages = await self.clients.matchAll({ type: "window" });
  pages.forEach((c) => c.postMessage("changed"));
}

// A tap opens the reminder's card; Snooze and Done act without opening
// anything (actOn).
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  if (event.action === "snooze" || event.action === "done") {
    event.waitUntil(actOn(event.action, data));
    return;
  }
  event.waitUntil(openPage(data.url));
});

// openPage shows url in a CORE window already open if there is one, else
// in a new one.
async function openPage(path) {
  const url = new URL(path || "/dashboard/kanban/reminders", self.location.origin);
  if (url.origin !== self.location.origin) return undefined;
  const pages = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  const page = pages.find((c) => new URL(c.url).origin === self.location.origin);
  if (page) {
    await page.focus();
    if ("navigate" in page) return page.navigate(url.href).catch(() => self.clients.openWindow(url.href));
    return undefined;
  }
  return self.clients.openWindow(url.href);
}

const SNOOZE_MS = 10 * 60 * 1000;

// snoozeItem is the Outbox item for Snooze: a new one-off reminder of the
// same message (and card), ten minutes on. It mirrors reminderCreateItem
// (src/pages/dashboard/kanban/reminders-outbox.ts); sw-actions.test.ts
// keeps the two alike.
function snoozeItem(account, p, now, id) {
  const at = new Date(now.getTime() + SNOOZE_MS).toISOString();
  const made = now.toISOString();
  const card = p.card_id ? { id: p.card_id, board_id: p.board_id, title: "" } : null;
  const schedule = { kind: "once", at };
  return {
    key: `${account}:${id}`,
    id,
    account,
    kind: "kanban-reminder",
    method: "POST",
    path: "/api/coreban/reminders",
    body: { id, message: p.message, schedule, ...(card && { card_id: card.id }), edited_at: made },
    shows: {
      reminder: {
        id,
        message: p.message,
        schedule,
        next_fire_at: at,
        paused: null,
        last_delivery: null,
        card,
        created_at: made,
        updated_at: made,
        queued: { state: "waiting" },
      },
    },
    after: [],
    made_at: made,
    seq: 0,
    state: "waiting",
    attempts: 0,
  };
}

// doneItem is the Outbox item for Done: the card moved to the end of its
// board's first Done column, as the card editor moves it. It mirrors
// kanbanCardMoveItem (src/pages/dashboard/kanban/kanban-outbox.ts).
function doneItem(account, p, now, unique) {
  const id = `${p.card_id}:move:0:${unique}`;
  const index = Number.MAX_SAFE_INTEGER;
  return {
    key: `${account}:${id}`,
    id,
    account,
    kind: "kanban-card-move",
    method: "POST",
    path: `/api/coreban/boards/${p.board_id}/cards/${p.card_id}/move`,
    body: { column_id: p.done_column_id, index, edited_at: now.toISOString() },
    shows: { board_id: p.board_id, card_id: p.card_id, column_id: p.done_column_id, index },
    after: [],
    made_at: now.toISOString(),
    seq: 0,
    state: "waiting",
    attempts: 0,
  };
}

// actOn queues a Snooze or Done as an Outbox write (ADR-0009) with this
// device's session, sends it if it can, and replaces the notification with
// how it went. Only for the account signed in here: for another, or with
// the session ended, nothing is kept and the card opens to sign in there.
async function actOn(action, p) {
  const db = await outboxDb();
  let item;
  try {
    const current = await outboxDo(db, "readonly", (s) => s.get("current-account"));
    if (!current || current !== p.owner || (action === "done" && !(p.card_id && p.done_column_id))) {
      return openPage(p.url);
    }
    const now = new Date();
    item = action === "snooze" ? snoozeItem(current, p, now, crypto.randomUUID()) : doneItem(current, p, now, crypto.randomUUID());
    await outboxDo(db, "readwrite", (s) => s.put(item, item.key));
  } finally {
    db.close();
  }
  const pages = await self.clients.matchAll({ type: "window" });
  pages.forEach((c) => c.postMessage("changed"));

  // A tab holding the queue's lock sends it itself.
  let outcome;
  try {
    const locks = self.navigator && self.navigator.locks;
    outcome = locks
      ? await locks.request(OUTBOX_LOCK, { ifAvailable: true }, (lock) => (lock ? sendOutbox() : "tab"))
      : await sendOutbox();
  } catch {
    outcome = "offline";
  }
  if (outcome === "signed-out") {
    await forgetItem(item);
    return openPage(p.url);
  }
  if (outcome === "offline" && self.registration.sync) {
    await self.registration.sync.register("core-outbox").catch(() => {});
  }
  const kept = await readItem(item);
  const what = action === "snooze" ? "snooze" : "mark done";
  let body;
  let sent = false;
  if (kept && kept.state === "refused") {
    body = `Couldn't ${what}: ${kept.reason || "the service refused it"}. Tap to open it.`;
  } else if (kept && outcome !== "tab") {
    body = `Will ${what} when back online.`;
  } else {
    sent = true;
    body =
      action === "snooze"
        ? `Snoozed until ${new Date(item.body.schedule.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}.`
        : "Card done.";
  }
  await self.registration.showNotification(p.message || p.title || "Reminder", {
    body,
    tag: p.tag || undefined,
    silent: true,
    icon: "/icon-192.png",
    badge: "/badge-96.png",
    data: { url: p.url },
  });
  if (sent) {
    // Out of the way once read.
    await new Promise((r) => setTimeout(r, 4000));
    const shown = await self.registration.getNotifications(p.tag ? { tag: p.tag } : undefined);
    shown.forEach((n) => n.body === body && n.close());
  }
  return undefined;
}

async function readItem(item) {
  const db = await outboxDb();
  try {
    return await outboxDo(db, "readonly", (s) => s.get(item.key));
  } finally {
    db.close();
  }
}

async function forgetItem(item) {
  const db = await outboxDb();
  try {
    await outboxDo(db, "readwrite", (s) => s.delete(item.key));
  } finally {
    db.close();
  }
  const pages = await self.clients.matchAll({ type: "window" });
  pages.forEach((c) => c.postMessage("changed"));
}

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
