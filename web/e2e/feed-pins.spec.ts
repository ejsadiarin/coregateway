import type { Page } from "@playwright/test";

import { API_URL as api, expect, login, test } from "./fixtures";

// Pinned notes (#133): a pin keeps a note in its place and marks it; the
// Pinned view shows only pinned notes, and the rail beside the Feed lists
// them, each a way to its note.

const unique = (prefix: string) => `${prefix} ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

const feed = (page: Page) => page.getByRole("log", { name: "Feed" });
const noteItem = (page: Page, text: string) => feed(page).getByRole("listitem").filter({ hasText: text });
const show = (page: Page, view: string) =>
  page.getByRole("group", { name: "Show" }).getByRole("button", { name: view, exact: true }).click();
const rail = (page: Page) =>
  page.getByRole("complementary", { name: "Feed side panel" }).getByRole("region", { name: /Pinned/ });

async function post(page: Page, text: string) {
  await page.getByRole("textbox", { name: "New note" }).fill(text);
  await page.getByRole("textbox", { name: "New note" }).press("Enter");
  await expect(noteItem(page, text)).toBeVisible();
}

async function noteAction(page: Page, text: string, action: string) {
  await noteItem(page, text).getByRole("button", { name: "Note actions" }).click();
  await page.getByRole("menuitem", { name: action, exact: true }).click();
}

test.beforeEach(async ({ page }) => {
  await login(page);
  await page.goto("/dashboard/feed");
  await expect(page.getByRole("heading", { level: 1, name: "Feed" })).toBeVisible();
});

test("a pinned note keeps its place, shows in Pinned, and leaves it when unpinned", async ({ page }) => {
  const kept = unique("wifi password");
  const other = unique("passing thought");
  await post(page, kept);
  await post(page, other);

  await noteAction(page, kept, "Pin");
  await expect(noteItem(page, kept).getByRole("img", { name: "Pinned" })).toBeVisible();
  await expect(noteItem(page, other).getByRole("img", { name: "Pinned" })).toHaveCount(0);

  await show(page, "Pinned");
  await expect(noteItem(page, kept)).toBeVisible();
  await expect(noteItem(page, other)).toHaveCount(0);

  await page.reload();
  await show(page, "Pinned");
  await expect(noteItem(page, kept)).toBeVisible();

  await noteAction(page, kept, "Unpin");
  await expect(noteItem(page, kept)).toHaveCount(0);
  await show(page, "All");
  await expect(noteItem(page, kept)).toBeVisible();
  await expect(noteItem(page, kept).getByRole("img", { name: "Pinned" })).toHaveCount(0);
});

test.describe("on a wide screen", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("the rail lists pinned notes, and picking one goes to it in the Feed", async ({ page }) => {
    const text = unique("long ago pinned");
    const made: string[] = [];
    const postApi = async (t: string) => {
      const res = await page.request.post(`${api}/api/coreban/notes`, { data: { text: t } });
      made.push((await res.json()).id as string);
      return made[made.length - 1];
    };
    const id = await postApi(text);
    await page.request.patch(`${api}/api/coreban/notes/${id}`, { data: { pinned: true } });
    // Enough after it that it is pages back. Deleted after, so later specs
    // still find their own notes on the Feed's first page.
    for (let i = 0; i < 60; i++) await postApi(unique(`filler ${i}`));
    try {
      await page.reload();

      await rail(page)
        .getByRole("button", { name: new RegExp(text) })
        .click();
      await expect(noteItem(page, text)).toHaveClass(/feed-landed/);
      await expect(noteItem(page, text)).toBeInViewport();

      // Pinned from the Feed, it joins the rail at once.
      const fresh = unique("pinned just now");
      await post(page, fresh);
      await noteAction(page, fresh, "Pin");
      await expect(rail(page).getByRole("button", { name: new RegExp(fresh) })).toBeVisible();

      // Archived, it leaves the rail; restored, it is back, still pinned.
      await noteAction(page, fresh, "Archive");
      await expect(rail(page).getByRole("button", { name: new RegExp(fresh) })).toHaveCount(0);
      await show(page, "Archived");
      await noteItem(page, fresh)
        .getByRole("button", { name: /Archived/ })
        .click();
      await noteItem(page, fresh).getByRole("button", { name: "Restore" }).click();
      await expect(rail(page).getByRole("button", { name: new RegExp(fresh) })).toBeVisible();
    } finally {
      for (const n of made) await page.request.delete(`${api}/api/coreban/notes/${n}`);
    }
  });
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("Pinned is one of the Feed's views, and the rail stays hidden", async ({ page }) => {
    const text = unique("phone pin");
    // A phone's Enter types a line break; Send posts.
    await page.getByRole("textbox", { name: "New note" }).fill(text);
    await page.getByRole("button", { name: "Send" }).click();
    await expect(noteItem(page, text)).toBeVisible();
    await noteAction(page, text, "Pin");
    await show(page, "Pinned");
    await expect(noteItem(page, text)).toBeVisible();
    await expect(page.getByRole("complementary", { name: "Feed side panel" })).toBeHidden();
  });
});

// Offline, a pin waits in the Outbox queue (ADR-0009) like an archive: it
// shows at once, lists in the queue, and reaches coreban once online. As in
// outbox.spec.ts, the dev server has no service worker, so page loads are
// let through while /api fails.
test("a pin made offline shows at once and sends once online", async ({ page, context, consoleErrors }) => {
  const text = unique("pin while offline");
  await post(page, text);
  const waiting = page.getByRole("button", { name: /waiting to send/ });
  await expect(waiting).toHaveCount(0);

  const web = new URL(page.url()).origin;
  await context.route(
    (url) => url.origin === web,
    async (route) => route.fulfill({ response: await route.fetch() }),
  );
  await context.setOffline(true);
  await noteAction(page, text, "Pin");
  await expect(noteItem(page, text).getByRole("img", { name: "Pinned" })).toBeVisible();
  await expect(waiting).toHaveText(/1 waiting to send/);
  await waiting.click();
  await expect(page.getByRole("dialog", { name: "Waiting to send" })).toContainText(`Pinned a note: ${text}`);
  await page.keyboard.press("Escape");

  await context.setOffline(false);
  await context.unrouteAll({ behavior: "ignoreErrors" });
  await expect(waiting).toHaveCount(0, { timeout: 20_000 });
  await page.reload();
  await expect(noteItem(page, text).getByRole("img", { name: "Pinned" })).toBeVisible();

  const expected =
    /ERR_INTERNET_DISCONNECTED|Failed to fetch|\[vite\] failed to connect to websocket|access the `loopback` address space|more-private address space/;
  for (let i = consoleErrors.length - 1; i >= 0; i--) if (expected.test(consoleErrors[i])) consoleErrors.splice(i, 1);
});
