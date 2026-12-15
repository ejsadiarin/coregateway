import { deflateSync } from "node:zlib";
import type { BrowserContext, Page } from "@playwright/test";

import { expect, login, test } from "./fixtures";

// Photos and videos in the Outbox queue (coregateway#94, ADR-0009): a
// photo picked offline is prepared on the device, kept with its note in
// IndexedDB, shown at once from there, and reserved, uploaded and posted
// once the connection is back.
//
// As in outbox.spec.ts, goOffline stands in for the service worker the dev
// server doesn't have: page loads still reach the web, every /api request
// (and the bucket) fails as it does with no connection.

const unique = (prefix: string) => `${prefix} ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const feed = (page: Page) => page.getByRole("log", { name: "Feed" });
const noteItem = (page: Page, text: string) => feed(page).getByRole("listitem").filter({ hasText: text });
const composer = (page: Page) => page.getByRole("textbox", { name: "New note" });
const tray = (page: Page) => page.getByRole("list", { name: "Attachments to send" });
const waitingCount = (page: Page) => page.getByRole("button", { name: /waiting to send|couldn't send/ });

// png makes a small real PNG, a different colour per seed.
function png(seed: number): Buffer {
  const width = 60;
  const height = 40;
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (b: Buffer) => {
    let c = 0xffffffff;
    for (const x of b) c = crcTable[(c ^ x) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc(body));
    return Buffer.concat([len, body, sum]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 2;
  const row = Buffer.alloc(1 + width * 3);
  for (let x = 0; x < width; x++) row.set([(seed * 40 + x) & 0xff, (seed * 90) & 0xff, (x * 4) & 0xff], 1 + x * 3);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(Buffer.concat(Array.from({ length: height }, () => row)))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}
const image = (name: string, seed = 0) => ({ name, mimeType: "image/png", buffer: png(seed) });

// noisyPng is a large, incompressible PNG, so its upload takes long enough
// to watch.
function noisyPng(name: string): { name: string; mimeType: string; buffer: Buffer } {
  const width = 900;
  const height = 700;
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (b: Buffer) => {
    let c = 0xffffffff;
    for (const x of b) c = crcTable[(c ^ x) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc(body));
    return Buffer.concat([len, body, sum]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 2;
  let seed = 7;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed & 0xff;
  };
  const rows = Array.from({ length: height }, () => {
    const row = Buffer.alloc(1 + width * 3);
    for (let i = 1; i < row.length; i++) row[i] = rnd();
    return row;
  });
  return {
    name,
    mimeType: "image/png",
    buffer: Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk("IHDR", header),
      chunk("IDAT", deflateSync(Buffer.concat(rows))),
      chunk("IEND", Buffer.alloc(0)),
    ]),
  };
}

async function attach(page: Page, files: ReturnType<typeof image>[]) {
  await page.getByRole("button", { name: "Add photos, videos or files" }).click();
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("menuitem", { name: "Files" }).click();
  await (await chooser).setFiles(files);
  await expect(tray(page).getByText("Ready")).toHaveCount(files.length, { timeout: 20_000 });
}

async function goOffline(context: BrowserContext, page: Page) {
  const web = new URL(page.url()).origin;
  await context.route(
    (url) => url.origin === web,
    async (route) => route.fulfill({ response: await route.fetch() }),
  );
  await context.setOffline(true);
}

async function goOnline(context: BrowserContext) {
  await context.setOffline(false);
  await context.unrouteAll({ behavior: "ignoreErrors" });
}

function dropOfflineNoise(errors: string[]) {
  const expected =
    /ERR_INTERNET_DISCONNECTED|Failed to fetch|\[vite\] failed to connect to websocket|access the `loopback` address space|more-private address space|status of 40\d/;
  for (let i = errors.length - 1; i >= 0; i--) {
    if (expected.test(errors[i])) errors.splice(i, 1);
  }
}

async function erase(page: Page, text: string) {
  const note = noteItem(page, text);
  await note.getByRole("button", { name: "Note actions" }).click();
  await page.getByRole("menuitem", { name: "Permanently delete" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Permanently delete" }).click();
  await expect(note).toHaveCount(0);
}

test.beforeEach(async ({ page }) => {
  await login(page);
  await page.goto("/dashboard/feed");
  await expect(feed(page)).toBeVisible();
});

test("a photo posted offline shows at once, survives a reload, and posts once online", async ({
  page,
  context,
  consoleErrors,
}) => {
  await goOffline(context, page);
  const caption = unique("offline photo");
  await attach(page, [image("beach.png", 3)]);
  await composer(page).fill(caption);
  await composer(page).press("Enter");
  await expect(composer(page)).toHaveText("", { useInnerText: true });
  await expect(tray(page)).toHaveCount(0);

  // Shown from the device, waiting to send.
  const note = noteItem(page, caption);
  const thumb = note.getByRole("button", { name: "Open image 1 of 1" }).locator("img");
  await expect(thumb).toHaveAttribute("src", /^blob:/);
  await expect(thumb).toHaveJSProperty("complete", true);
  expect(await thumb.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  await expect(note.getByText("Waiting to send", { exact: false })).toBeAttached();

  // Closing and opening the app keeps the note and its photo.
  await page.reload();
  await expect(thumb).toHaveAttribute("src", /^blob:/);
  await expect(waitingCount(page)).toHaveText(/1 waiting to send/);

  // Back online: reserved, uploaded, posted; coreban's link replaces the
  // device's copy.
  await goOnline(context);
  await page.reload();
  await expect(waitingCount(page)).toHaveCount(0, { timeout: 20_000 });
  await expect(thumb).toHaveAttribute("src", /^http/);

  // coreban has it once, with its photo, and the device keeps nothing.
  await page.reload();
  await expect(noteItem(page, caption)).toHaveCount(1);
  await expect(thumb).toHaveJSProperty("complete", true);
  const left = await page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        const open = indexedDB.open("core-outbox");
        open.onsuccess = () => {
          const req = open.result.transaction("items").objectStore("items").getAll();
          req.onsuccess = () => resolve(req.result.filter((v) => v && typeof v === "object" && "files" in v).length);
        };
      }),
  );
  expect(left).toBe(0);

  await erase(page, caption);
  dropOfflineNoise(consoleErrors);
});

test("a refused file marks its note couldn't send; Edit drops it and the rest sends", async ({
  page,
  consoleErrors,
}) => {
  // The second file reserved is refused, as coreban refuses one over quota.
  let reserved = 0;
  let refuse = true;
  await page.route("**/api/coreban/attachments", (route) => {
    if (route.request().method() === "POST" && ++reserved === 2 && refuse) {
      return route.fulfill({
        status: 409,
        contentType: "application/json",
        body: JSON.stringify({ error: "this would take you over your attachment quota" }),
      });
    }
    return route.fallback();
  });

  const caption = unique("two photos");
  await attach(page, [image("keep.png", 1), image("big.png", 2)]);
  await composer(page).fill(caption);
  await composer(page).press("Enter");
  const alert = page.getByRole("alert").filter({ hasText: "Couldn't send" });
  await expect(alert).toContainText("big.png: this would take you over your attachment quota");
  await expect(page.getByRole("button", { name: /1 couldn't send/ })).toBeVisible();

  // Edit brings the caption and both files back; the refused one says why.
  refuse = false;
  await alert.getByRole("button", { name: "Edit" }).click();
  await expect(composer(page)).toHaveText(caption, { useInnerText: true });
  const big = tray(page).getByRole("listitem", { name: "big.png" });
  await expect(big.getByRole("alert")).toContainText("over your attachment quota");
  await big.getByRole("button", { name: "Remove big.png" }).click();
  await expect(tray(page).getByText("Ready")).toHaveCount(1);
  await composer(page).press("Enter");

  await expect(waitingCount(page)).toHaveCount(0, { timeout: 20_000 });
  const note = noteItem(page, caption);
  await expect(note.getByRole("button", { name: "Open image 1 of 1" }).locator("img")).toHaveAttribute("src", /^http/);
  await page.reload();
  await expect(noteItem(page, caption)).toHaveCount(1);
  await expect(note.getByRole("list", { name: "Attachments" }).getByRole("listitem")).toHaveCount(1);

  await erase(page, caption);
  dropOfflineNoise(consoleErrors);
});

// coregateway#106: a note with photos shows how much of them has gone up
// while it sends, and the line goes when the note is confirmed.
test("a sending photo shows its upload progress, then it clears", async ({ page, context, consoleErrors }) => {
  const cdp = await context.newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: 0,
    downloadThroughput: -1,
    uploadThroughput: 40 * 1024,
  });

  const caption = unique("big photo");
  await attach(page, [noisyPng("big.png")]);
  await composer(page).fill(caption);
  await composer(page).press("Enter");
  const note = noteItem(page, caption);
  await expect(note.getByText(/Uploading .* \/ /)).toBeVisible({ timeout: 15_000 });
  await expect(waitingCount(page)).toHaveCount(0, { timeout: 40_000 });
  await expect(note.getByText("Uploading", { exact: false })).toHaveCount(0);
  await expect(note.getByRole("button", { name: "Open image 1 of 1" }).locator("img")).toHaveAttribute("src", /^http/);

  await erase(page, caption);
  dropOfflineNoise(consoleErrors);
});

test("a full device: the composer says so and keeps the note", async ({ page, consoleErrors }) => {
  // Storage is full for anything carrying files.
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value: unknown, key?: IDBValidKey) {
      if (value && typeof value === "object" && "files" in value) throw new DOMException("full", "QuotaExceededError");
      return put.call(this, value, key);
    };
  });
  const caption = unique("no room");
  await attach(page, [image("room.png", 4)]);
  await composer(page).fill(caption);
  await composer(page).press("Enter");
  await expect(page.getByText("This device is full: free up some space, then send this note again.")).toBeVisible();
  await expect(composer(page)).toHaveText(caption, { useInnerText: true });
  await expect(tray(page).getByText("Ready")).toHaveCount(1);
  await expect(noteItem(page, caption)).toHaveCount(0);
  dropOfflineNoise(consoleErrors);
});
