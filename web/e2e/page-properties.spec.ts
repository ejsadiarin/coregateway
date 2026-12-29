import type { Page } from "@playwright/test";

import { API_URL, expect, login, test } from "./fixtures";

// A page's properties (#299): its date and tags, folded into the line under
// its title, kept beside its text and never in it.

const unique = (prefix: string) => `${prefix} ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const notes = `${API_URL}/api/coreban/notes`;

interface Served {
  id: string;
  text: string;
  front: string;
  posted_at: string;
  attachments?: { id: string; filename: string }[];
}

async function makePage(page: Page, text: string): Promise<Served> {
  const made = await page.request.post(notes, { data: { text } });
  expect(made.ok()).toBe(true);
  const { id } = await made.json();
  const paged = await page.request.patch(`${notes}/${id}`, { data: { page: true } });
  expect(paged.ok()).toBe(true);
  return paged.json();
}
const served = async (page: Page, id: string): Promise<Served> => (await page.request.get(`${notes}/${id}`)).json();

const box = (page: Page) => page.getByRole("region", { name: "Properties" });
const icon = (page: Page) => page.getByRole("button", { name: "Properties", exact: true });
const tagsLine = (page: Page) => page.getByRole("list", { name: "Tags" });

async function addTag(page: Page, tag: string) {
  const input = box(page).getByRole("combobox", { name: "Tags" });
  await input.fill(tag);
  await input.press("Enter");
}

test.beforeEach(async ({ page }) => {
  await login(page);
});

test("a page's date and tags are edited from its icon, and its text stays as it was", async ({ page }) => {
  const title = unique("Kept page");
  // A page may hold what looks like front matter, as a saved post does.
  const text = `${title}\n\n---\ndate: not a property\ntags: [no]\n---\n\n> quoted  \n> as it came\n\n---\nend`;
  const before = await makePage(page, text);
  await page.goto(`/dashboard/feed/pages/${before.id}`);
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeAttached();
  await expect(icon(page)).toHaveAttribute("aria-expanded", "false");
  await expect(box(page)).toBeHidden();
  await expect(tagsLine(page)).toHaveCount(0);

  // Two tags one right after the other are both kept; the date isn't moved.
  await icon(page).click();
  await expect(box(page).getByLabel("Date")).not.toHaveValue("");
  await addTag(page, "Travel");
  await addTag(page, "Beach");
  await expect(tagsLine(page)).toHaveText("#Travel#Beach");
  await expect.poll(async () => (await served(page, before.id)).front).toBe("tags:\n  - Travel\n  - Beach");
  expect(await served(page, before.id)).toMatchObject({ text: before.text, posted_at: before.posted_at });

  // A day to come is refused; a past one moves the page.
  const date = box(page).getByLabel("Date");
  await date.fill("2999-01-01T08:00");
  await date.press("Enter");
  await expect(page.getByRole("alert")).toContainText("can't be in the future");
  await date.fill("2026-01-05T07:30");
  await date.press("Enter");
  await expect(page.getByText("Jan 5, 2026 · 7:30 AM")).toBeVisible();
  await expect.poll(async () => (await served(page, before.id)).posted_at).toMatch(/^2026-01-0[456]T/);

  // Any property, as text.
  await box(page).getByRole("button", { name: "Edit all properties as text" }).click();
  const all = box(page).getByRole("textbox", { name: "Front matter" });
  await expect(all).toHaveValue(/date: 2026-01-05T7:30/);
  await all.fill("date: 2026-01-05T7:30\ntags: [Travel]\nmood: good");
  await box(page).getByRole("button", { name: "Save properties" }).click();
  await expect.poll(async () => (await served(page, before.id)).front).toBe("date: 2026-01-05T7:30\ntags: [Travel]\nmood: good");
  expect((await served(page, before.id)).text).toBe(before.text);

  // Kept after a reload, closed again.
  await page.reload();
  await expect(page.getByText("Jan 5, 2026 · 7:30 AM")).toBeVisible();
  await expect(tagsLine(page)).toHaveText("#Travel");
  await expect(box(page)).toBeHidden();

  // The list shows its tags, and finds it by one.
  await page.goto("/dashboard/feed/pages");
  await page.getByRole("searchbox", { name: "Find a page" }).fill(`#travel ${title}`);
  const row = page.getByRole("list", { name: "Pages" }).getByRole("listitem");
  await expect(row).toHaveCount(1);
  await expect(row).toContainText("#Travel");
  await expect(row).toContainText("Jan 5");
});

test("typing and a tag right after it are both saved", async ({ page }) => {
  const title = unique("Typed page");
  const { id } = await makePage(page, `${title}\n\nfirst`);
  await page.goto(`/dashboard/feed/pages/${id}`);
  await icon(page).click();
  const editor = page.getByRole("textbox", { name: "Page text" });
  await editor.getByText("first").click();
  await page.keyboard.press("End");
  await page.keyboard.type(" and second");
  await addTag(page, "Quick");
  await expect.poll(async () => (await served(page, id)).front).toContain("Quick");
  await expect.poll(async () => (await served(page, id)).text).toBe(`${title}\n\nfirst and second`);
  await expect(editor).toContainText("first and second");
});

// The user's saved posts: their text and files must not change (#299).
test("a saved link takes a date and tags, its text and files the same", async ({ page }) => {
  await page.goto("/dashboard/feed/pages?save");
  const dialog = page.getByRole("dialog", { name: "Save a link" });
  await dialog.getByLabel("Link").fill("https://127.0.0.1/post");
  await dialog.getByRole("button", { name: "Save as a page" }).click();
  const title = unique("How lamps work");
  await dialog.getByLabel("Text").fill(`${title}\n\nThe wick **draws** the oil.\n\n---\n\n> a quote\n\n---`);
  await dialog.getByRole("button", { name: "Save as a page" }).click();
  await expect(page).toHaveURL(/\/dashboard\/feed\/pages\/[0-9a-f-]{36}$/);
  const id = page.url().split("/").pop()!;
  await page.getByLabel("Attach a file").setInputFiles({
    name: "lamp.png",
    mimeType: "image/png",
    buffer: Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
      "base64",
    ),
  });
  await expect.poll(async () => (await served(page, id)).attachments?.length ?? 0, { timeout: 15_000 }).toBe(1);
  await expect.poll(async () => (await served(page, id)).text, { timeout: 15_000 }).toContain("![](");
  await expect(page.getByRole("status").filter({ hasText: /^Saved$/ })).toBeVisible();
  const before = await served(page, id);

  await icon(page).click();
  await addTag(page, "Lamps");
  const date = box(page).getByLabel("Date");
  await date.fill("2026-03-10T09:05");
  await date.press("Enter");
  await expect.poll(async () => (await served(page, id)).front).toBe("tags:\n  - Lamps\ndate: 2026-03-10T9:05");
  await page.reload();
  await expect(tagsLine(page)).toHaveText("#Lamps");
  const after = await served(page, id);
  expect(after.text).toBe(before.text);
  expect(after.attachments!.map((a) => [a.id, a.filename])).toEqual(before.attachments!.map((a) => [a.id, a.filename]));
});

test("an archived page's properties are read, not edited", async ({ page }) => {
  const { id } = await makePage(page, unique("Put away"));
  expect((await page.request.patch(`${notes}/${id}`, { data: { front: "tags: [Old]" } })).ok()).toBe(true);
  expect((await page.request.patch(`${notes}/${id}`, { data: { archived: true } })).ok()).toBe(true);
  await page.goto(`/dashboard/feed/pages/${id}`);
  await expect(tagsLine(page)).toHaveText("#Old");
  await expect(icon(page)).toHaveCount(0);
});

test("a coreban that sends no properties shows the page as before", async ({ page }) => {
  const { id } = await makePage(page, unique("Older coreban"));
  await page.route(/\/api\/coreban\/notes/, async (route) => {
    const res = await route.fetch();
    await route.fulfill({ response: res, body: (await res.text()).replace(/"front":"[^"]*",?/g, "") });
  });
  await page.goto(`/dashboard/feed/pages/${id}`);
  await expect(page.getByRole("status").filter({ hasText: /^Saved$/ })).toBeVisible();
  await expect(icon(page)).toHaveCount(0);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("the line and its box fit, and hiding the box keeps a tag being typed", async ({ page }) => {
    const { id } = await makePage(page, `${unique("Phone properties")}\n\nBody`);
    await page.goto(`/dashboard/feed/pages/${id}`);
    await page.screenshot({ path: "test-results/page-properties-closed.png" });
    await icon(page).tap();
    await addTag(page, "Reading");
    await page.screenshot({ path: "test-results/page-properties-open.png" });
    await box(page).getByRole("combobox", { name: "Tags" }).fill("Half-typed");
    await icon(page).tap();
    await expect(box(page)).toBeHidden();
    await expect(tagsLine(page)).toHaveText("#Reading#Half-typed");
    await page.screenshot({ path: "test-results/page-properties-tagged.png" });
    const size = await icon(page).boundingBox();
    expect(Math.min(size!.width, size!.height)).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  });
});

// As in feed-pages.spec.ts: page loads go through while /api fails.
test("a tag and date set offline show at once and send once online", async ({ page, context, consoleErrors }) => {
  const title = unique("Train page");
  const before = await makePage(page, `${title}\n\nBody`);
  await page.goto(`/dashboard/feed/pages/${before.id}`);
  await icon(page).click();
  const web = new URL(page.url()).origin;
  await context.route(
    (url) => url.origin === web,
    async (route) => route.fulfill({ response: await route.fetch() }),
  );
  await context.setOffline(true);
  await addTag(page, "Offline");
  const date = box(page).getByLabel("Date");
  await date.fill("2026-02-03T10:00");
  await date.press("Enter");
  await expect(page.getByText("Feb 3, 2026 · 10:00 AM")).toBeVisible();
  await expect(tagsLine(page)).toHaveText("#Offline");
  await expect(page.getByRole("status").filter({ hasText: "Waiting to send" })).toBeVisible();

  await context.setOffline(false);
  await context.unrouteAll({ behavior: "ignoreErrors" });
  await expect.poll(async () => (await served(page, before.id)).front, { timeout: 25_000 }).toBe("tags:\n  - Offline\ndate: 2026-02-03T10:00");
  expect((await served(page, before.id)).text).toBe(before.text);
  const expected = /ERR_INTERNET_DISCONNECTED|Failed to fetch|\[vite\] failed to connect to websocket|access the `loopback` address space|more-private address space/;
  for (let i = consoleErrors.length - 1; i >= 0; i--) if (expected.test(consoleErrors[i])) consoleErrors.splice(i, 1);
});
