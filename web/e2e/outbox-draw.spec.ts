import type { BrowserContext, Page } from "@playwright/test";

import { API_URL as api, expect, holdToConfirm, login, newDrawBoard, test } from "./fixtures";

// Draw through the Outbox queue (coregateway#99, coredraw ADR-0001): two
// devices draw on one board with no connection. Each save waits on its
// device; once back online, the save coredraw refuses for an old revision
// is merged element by element with what the other device saved, so both
// drawings are kept, and a deletion made offline stays deleted.

type Element = { id: string; type: string; isDeleted?: boolean };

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

function dropNoise(errors: string[]) {
  const known = [
    /Can't call %s on a component that is not yet mounted/,
    /Permissions policy violation: unload is not allowed/,
    /scheduled from inside an update function/,
    /ERR_INTERNET_DISCONNECTED|Failed to fetch|\[vite\] failed to connect to websocket/,
    /status of 409/,
  ];
  for (let i = errors.length - 1; i >= 0; i--) {
    if (known.some((pattern) => pattern.test(errors[i]))) errors.splice(i, 1);
  }
}

const status = (page: Page) => page.getByRole("status").filter({ hasText: /Saved|Saving|Waiting|Couldn't/ });

// stroke draws one freehand stroke across the canvas at (fx, fy), as
// fractions of its box.
async function stroke(page: Page, fx: number, fy: number) {
  const box = (await page.locator(".coredraw-canvas").boundingBox())!;
  await page.getByTestId("draw-tool-rail").getByRole("button", { name: "Draw", exact: true }).click();
  const x = box.x + box.width * fx;
  const y = box.y + box.height * fy;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 120, y + 40, { steps: 15 });
  await page.mouse.up();
}

async function saved(page: Page, id: string): Promise<{ revision: number; elements: Element[] }> {
  const res = await page.request.get(`${api}/api/coredraw/boards/${id}`);
  expect(res.ok()).toBe(true);
  const board = await res.json();
  return { revision: board.revision, elements: board.snapshot?.elements ?? [] };
}

test("two devices drawing offline on one board both keep their drawings", async ({ page, browser, consoleErrors }) => {
  test.setTimeout(90_000);
  const phone = page.context();
  await login(page);
  await newDrawBoard(page, "two devices");
  const id = page.url().split("/").pop()!;

  // A first stroke, saved online, that the phone will delete offline.
  await stroke(page, 0.2, 0.2);
  await expect
    .poll(async () => (await saved(page, id)).elements.filter((e) => e.type === "freedraw").length, { timeout: 10_000 })
    .toBe(1);
  await expect(status(page)).toHaveText("Saved");
  const before = await saved(page, id);
  const first = before.elements.find((e) => e.type === "freedraw" && !e.isDeleted)!;
  expect(first).toBeDefined();

  // The laptop opens the same board.
  const laptop = await browser.newContext();
  const other = await laptop.newPage();
  await login(other);
  await other.goto(`/dashboard/draw/${id}`);
  await expect(other.locator(".coredraw-canvas")).toBeVisible();
  await expect(status(other)).toHaveText("Saved");

  // Both go offline and draw.
  await goOffline(phone, page);
  await goOffline(laptop, other);

  await page.getByTestId("draw-tool-rail").getByRole("button", { name: "Select", exact: true }).click();
  const box = (await page.locator(".coredraw-canvas").boundingBox())!;
  await page.mouse.click(box.x + 240, box.y + 40);
  await page.keyboard.press("Control+a");
  await page.keyboard.press("Delete");
  await stroke(page, 0.3, 0.6);
  await expect(status(page)).toHaveText(/Waiting to send/, { timeout: 10_000 });

  await stroke(other, 0.6, 0.3);
  await expect(status(other)).toHaveText(/Waiting to send/, { timeout: 10_000 });

  // The phone sends first: its save still matches the board's revision.
  await goOnline(phone);
  await expect(status(page)).toHaveText("Saved", { timeout: 15_000 });

  // The laptop's save is now for an old revision: it is merged, not lost.
  await goOnline(laptop);
  await expect(status(other)).toHaveText("Saved", { timeout: 15_000 });

  const after = await saved(page, id);
  const live = after.elements.filter((e) => e.type === "freedraw" && !e.isDeleted);
  expect(live).toHaveLength(2);
  // The stroke deleted on the phone stays deleted, as a tombstone.
  expect(after.elements.find((e) => e.id === first.id)?.isDeleted).toBe(true);
  expect(after.revision).toBeGreaterThan(before.revision + 1);

  // The laptop's open canvas took in the phone's stroke too: its next save
  // keeps both.
  await stroke(other, 0.7, 0.7);
  await expect(status(other)).toHaveText("Saved", { timeout: 15_000 });
  await expect
    .poll(async () => (await saved(page, id)).elements.filter((e) => e.type === "freedraw" && !e.isDeleted).length, {
      timeout: 10_000,
    })
    .toBe(3);

  await laptop.close();
  dropNoise(consoleErrors);
});

test("a board made offline opens at once and reaches coredraw once online", async ({
  page,
  context,
  consoleErrors,
}) => {
  await login(page);
  await page.goto("/dashboard/draw");
  await expect(page.getByLabel("New board title")).toBeVisible();
  await goOffline(context, page);

  const title = `offline board ${Date.now().toString(36)}`;
  await page.getByLabel("New board title").fill(title);
  await page.getByRole("button", { name: "New board" }).click();
  await page.waitForURL(/\/dashboard\/draw\/[0-9a-f-]+/);
  const id = page.url().split("/").pop()!;
  await expect(page.locator(".coredraw-canvas")).toBeVisible();
  await stroke(page, 0.4, 0.4);
  await expect(status(page)).toHaveText(/Waiting to send/, { timeout: 10_000 });

  await goOnline(context);
  await expect(status(page)).toHaveText("Saved", { timeout: 15_000 });
  const board = await saved(page, id);
  expect(board.elements.filter((e) => e.type === "freedraw" && !e.isDeleted)).toHaveLength(1);
  const res = await page.request.get(`${api}/api/coredraw/boards/${id}`);
  expect((await res.json()).title).toBe(title);
  dropNoise(consoleErrors);
});

test("a drawing saved to a board deleted elsewhere is kept to save as a file", async ({
  page,
  context,
  consoleErrors,
}) => {
  await login(page);
  const title = await newDrawBoard(page, "deleted elsewhere");
  const id = page.url().split("/").pop()!;
  await goOffline(context, page);
  await stroke(page, 0.4, 0.4);
  await expect(status(page)).toHaveText(/Waiting to send/, { timeout: 10_000 });

  // Another device deletes the board meanwhile (the test's own request
  // stands in for it), then this one comes back online.
  expect((await page.request.delete(`${api}/api/coredraw/boards/${id}`)).ok()).toBe(true);
  await goOnline(context);
  await expect(status(page)).toHaveText(/Couldn't save/, { timeout: 15_000 });
  await expect(status(page)).toHaveAttribute("aria-label", /deleted on another device/);

  // The boards page offers the drawing as a file.
  await page.getByRole("link", { name: "Boards" }).click();
  await page.getByRole("button", { name: /couldn't send/ }).click();
  const item = page.getByRole("dialog").getByRole("alert").filter({ hasText: "deleted on another device" });
  const saving = page.waitForEvent("download");
  await item.getByRole("button", { name: "Save a copy" }).click();
  const file = await saving;
  expect(file.suggestedFilename()).toBe(`${title}.excalidraw`);
  const scene = JSON.parse(await (await import("node:fs/promises")).readFile((await file.path())!, "utf8"));
  expect(scene.type).toBe("excalidraw");
  expect(scene.elements.filter((e: Element) => e.type === "freedraw")).toHaveLength(1);

  await page.getByRole("dialog").getByRole("button", { name: "Discard" }).click();
  dropNoise(consoleErrors);
});

// coregateway#104: deleting a board offline queues the delete; a board
// deleted elsewhere first is just gone.
test("a board deleted offline is deleted once online", async ({ page, context, consoleErrors }) => {
  await login(page);
  const title = await newDrawBoard(page, "deleted offline");
  const id = page.url().split("/").pop()!;
  await page.goto("/dashboard/draw");
  await expect(page.getByRole("main").getByText(title, { exact: true })).toBeVisible();

  await goOffline(context, page);
  await page.getByRole("button", { name: `Actions for ${title}` }).click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  const hold = page.getByRole("alertdialog").getByRole("button", { name: "Hold to delete" });
  await holdToConfirm(page, hold);
  await expect(page.getByRole("main").getByText(title, { exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /1 waiting to send/ })).toBeVisible();

  await goOnline(context);
  await page.reload();
  await expect(page.getByRole("button", { name: /waiting to send/ })).toHaveCount(0, { timeout: 20_000 });
  await expect(page.getByRole("main").getByText(title, { exact: true })).toHaveCount(0);
  // The count reads 0 while the reloaded page is still reading the queue
  // from the device, so wait for coredraw itself.
  await expect
    .poll(async () => (await page.request.get(`${api}/api/coredraw/boards/${id}`)).status(), { timeout: 20_000 })
    .toBe(404);
  // The editor's own unmount notices settle after the boards page shows.
  await page.waitForTimeout(500);
  dropNoise(consoleErrors);
});


test("two tabs drawing offline on one board keep both drawings", async ({ page, context, consoleErrors }) => {
  test.setTimeout(60_000);
  await login(page);
  await newDrawBoard(page, "two tabs");
  const id = page.url().split("/").pop()!;
  const tab = await context.newPage();
  await tab.goto(`/dashboard/draw/${id}`);
  await expect(tab.locator(".coredraw-canvas")).toBeVisible();

  await goOffline(context, page);
  await stroke(page, 0.2, 0.3);
  await expect(status(page)).toHaveText(/Waiting to send/, { timeout: 10_000 });
  // The second tab's save of the board joins the first's, not replaces it.
  await stroke(tab, 0.6, 0.6);
  await expect(status(tab)).toHaveText(/Waiting to send/, { timeout: 10_000 });

  await goOnline(context);
  await expect
    .poll(async () => (await saved(page, id)).elements.filter((e) => e.type === "freedraw" && !e.isDeleted).length, {
      timeout: 15_000,
    })
    .toBe(2);
  await tab.close();
  dropNoise(consoleErrors);
});

// A board is renamed from its title in the editor (#108), through the queue
// like a rename from the Boards list.
test("a board renamed from the editor keeps its title, offline too", async ({ page, context, consoleErrors }) => {
  test.setTimeout(60_000);
  await login(page);
  await newDrawBoard(page, "editor rename");
  const id = page.url().split("/").pop()!;
  const title = (page: Page) => page.getByRole("button", { name: /^Rename board: / });
  const titleOnCoredraw = async () => (await (await page.request.get(`${api}/api/coredraw/boards/${id}`)).json()).title;

  await title(page).click();
  await page.getByLabel("Board title").fill("Renamed online");
  await page.keyboard.press("Enter");
  await expect(title(page)).toHaveAccessibleName("Rename board: Renamed online");
  await expect.poll(titleOnCoredraw, { timeout: 10_000 }).toBe("Renamed online");
  await page.reload();
  await expect(title(page)).toHaveAccessibleName("Rename board: Renamed online");

  // Esc and an empty title both keep the old one.
  await title(page).click();
  await page.getByLabel("Board title").fill("Not this");
  await page.keyboard.press("Escape");
  await expect(title(page)).toHaveAccessibleName("Rename board: Renamed online");
  await title(page).click();
  await page.getByLabel("Board title").fill("   ");
  await page.keyboard.press("Enter");
  await expect(title(page)).toHaveAccessibleName("Rename board: Renamed online");

  // Offline it shows at once and reaches coredraw once back.
  await goOffline(context, page);
  await title(page).click();
  await page.getByLabel("Board title").fill("Renamed offline");
  await page.keyboard.press("Enter");
  await expect(title(page)).toHaveAccessibleName("Rename board: Renamed offline");
  // The breadcrumb follows.
  await expect(page.locator("header nav")).toContainText("RENAMED OFFLINE");
  await goOnline(context);
  await expect.poll(titleOnCoredraw, { timeout: 20_000 }).toBe("Renamed offline");
  dropNoise(consoleErrors);
});

// A board starts without a title and is named in the editor (#111).
test("a board starts untitled and is named in the editor, offline too", async ({ page, context, consoleErrors }) => {
  test.setTimeout(60_000);
  await login(page);
  const coredrawTitle = async (id: string) =>
    (await (await page.request.get(`${api}/api/coredraw/boards/${id}`)).json()).title;

  await page.goto("/dashboard/draw");
  await page.getByRole("button", { name: "New board" }).click();
  await page.waitForURL(/\/dashboard\/draw\/[0-9a-f-]+/);
  const input = page.getByLabel("Board title");
  await expect(input).toBeFocused();
  await expect(input).toHaveValue("Untitled board");
  const named = `Named ${Date.now().toString(36)}`;
  await input.fill(named);
  await page.keyboard.press("Enter");
  const id = page.url().split("/").pop()!;
  await expect.poll(() => coredrawTitle(id), { timeout: 10_000 }).toBe(named);
  // A reload doesn't open the title again.
  await page.reload();
  await expect(page.getByRole("button", { name: `Rename board: ${named}` })).toBeVisible();
  await expect(page.getByLabel("Board title")).toHaveCount(0);

  // Offline, left untitled, it reaches coredraw as Untitled board.
  await page.goto("/dashboard/draw");
  await expect(page.getByLabel("New board title")).toBeVisible();
  await goOffline(context, page);
  await page.getByRole("button", { name: "New board" }).click();
  await page.waitForURL(/\/dashboard\/draw\/[0-9a-f-]+/);
  await expect(page.getByLabel("Board title")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Rename board: Untitled board" })).toBeVisible();
  const offlineId = page.url().split("/").pop()!;
  await goOnline(context);
  await expect.poll(() => coredrawTitle(offlineId), { timeout: 20_000 }).toBe("Untitled board");
  dropNoise(consoleErrors);
});

// Boards can be searched and sorted, offline too (#113).
test("boards are searched and sorted, offline too", async ({ page, context, consoleErrors }) => {
  test.setTimeout(60_000);
  await login(page);
  const tag = Date.now().toString(36);
  const zed = await newDrawBoard(page, `Zed ${tag}`);
  const alpha = await newDrawBoard(page, `Alpha ${tag}`);
  await page.goto("/dashboard/draw");
  const list = page.getByRole("list", { name: "Boards" });
  const titles = () => list.getByRole("link").allTextContents();
  const search = page.getByLabel("Search boards");

  await search.fill(tag);
  await expect.poll(titles).toEqual([alpha, zed]);
  await page.getByRole("group", { name: "Sort boards" }).getByRole("button", { name: "A–Z" }).click();
  await expect.poll(titles).toEqual([alpha, zed]);
  await search.fill(`zed ${tag}`);
  await expect.poll(titles).toEqual([zed]);

  // The sort is remembered; search covers a board made offline. (Going
  // offline after the reload: a reload offline opens on whatever list the
  // device last wrote, which may predate the newest board.)
  await page.reload();
  await expect(page.getByRole("group", { name: "Sort boards" }).getByRole("button", { name: "A–Z" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByRole("list", { name: "Boards" })).toBeVisible();
  await goOffline(context, page);
  await page.getByLabel("New board title").fill(`Middle ${tag}`);
  await page.getByRole("button", { name: "New board" }).click();
  await page.waitForURL(/\/dashboard\/draw\/[0-9a-f-]+/);
  await page.getByRole("link", { name: "Boards" }).click();
  await page.getByLabel("Search boards").fill(tag);
  await expect.poll(titles).toEqual([alpha, `Middle ${tag}`, zed]);
  await page.getByLabel("Search boards").fill(`nothing ${tag}`);
  await expect(page.getByText(/No boards match/)).toBeVisible();
  await page.getByRole("button", { name: "Clear search" }).click();
  await expect(page.getByLabel("Search boards")).toHaveValue("");
  await goOnline(context);
  dropNoise(consoleErrors);
});

test("board cards show a preview of the drawing, saved offline too", async ({ page, context, consoleErrors }) => {
  test.setTimeout(60_000);
  await login(page);
  const tag = Date.now().toString(36);
  const empty = await newDrawBoard(page, `Blank ${tag}`);
  const drawn = await newDrawBoard(page, `Sketch ${tag}`);
  const id = page.url().split("/").pop()!;
  await expect(page.locator(".coredraw-canvas")).toBeVisible();

  // Drawn offline: the save waits, and its preview goes with it.
  await goOffline(context, page);
  await stroke(page, 0.4, 0.4);
  await expect(status(page)).toHaveText(/Waiting to send/, { timeout: 10_000 });
  await goOnline(context);
  await expect(status(page)).toHaveText("Saved", { timeout: 15_000 });
  const board = await (await page.request.get(`${api}/api/coredraw/boards/${id}`)).json();
  expect(board.preview_revision).toBe(board.revision);
  const image = await page.request.get(`${api}/api/coredraw/boards/${id}/preview`);
  expect(image.headers()["content-type"]).toBe("image/png");

  await page.getByRole("link", { name: "Boards" }).click();
  await page.getByLabel("Search boards").fill(tag);
  const card = (title: string) =>
    page.getByRole("list", { name: "Boards" }).getByRole("listitem").filter({ hasText: title });
  const thumb = card(drawn).locator("[data-preview]");
  await expect(thumb).toHaveAttribute("data-preview", "image");
  await expect(thumb.locator("img")).toHaveJSProperty("complete", true);
  expect(await thumb.locator("img").evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  await expect(card(empty).locator("[data-preview]")).toHaveAttribute("data-preview", "empty");

  // Drawn in light, shown through the canvas's ink on a dark theme.
  const ink = () => thumb.locator(".draw-ink").evaluate((el) => getComputedStyle(el).filter);
  await page.getByRole("button", { name: "Color scheme" }).click();
  await page.getByRole("menuitem", { name: /Warm Paper/ }).click();
  await expect.poll(ink).toBe("none");
  await page.getByRole("button", { name: "Color scheme" }).click();
  await page.getByRole("menuitem", { name: /Ember Craft/ }).click();
  await expect.poll(ink).toContain("invert");

  // Kept on the device: it shows offline after a reload.
  await page.waitForTimeout(1500);
  await goOffline(context, page);
  await page.reload();
  await page.getByLabel("Search boards").fill(tag);
  await expect(card(drawn).locator("[data-preview]")).toHaveAttribute("data-preview", "image");
  await goOnline(context);
  dropNoise(consoleErrors);
});
