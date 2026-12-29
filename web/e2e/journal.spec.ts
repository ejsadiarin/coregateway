import { readFile, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import type { BrowserContext, Page } from "@playwright/test";
import { API_URL as api, expect, login, test } from "./fixtures";

// The journal (coregateway#177): scripts/e2e-up.sh has coreban read
// .e2e/journal and .e2e/assets as the homelab's journal folder and assets
// folder would be. Entries here are made up; nothing is copied anywhere.
// The journal is one per server, so these run one at a time and let it go
// at the end.

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../.e2e");
const journal = path.join(root, "journal");
const assets = path.join(root, "assets");

// A 1x1 PNG.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

const unique = (prefix: string) => `${prefix} ${Date.now().toString(36)}`;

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

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
};

test.describe.configure({ mode: "serial" });

test.beforeEach(async ({ page }) => {
  await login(page);
});

test.afterEach(async ({ page }) => {
  await page.request.put(`${api}/api/coreban/journal`, { data: { on: false } });
});

test("an admin turns the journal on, reads an entry with its image, and edits it in its file", async ({ page }) => {
  const title = unique("Rain, then sun");
  const name = `20240101 ${title}`;
  const image = `${name}-20240101090000000.png`;
  await writeFile(path.join(assets, image), PNG);
  const text = `---\ndate: 2024-01-01T9:05\ntags: [weather]\n---\n\nFirst words\n![[${image}]]\n`;
  await writeFile(path.join(journal, `${name}.md`), text);

  await page.goto("/dashboard/settings#journal");
  const toggle = page.locator("section#journal").getByRole("switch", { name: "Show my journal in Pages" });
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await expect(page.locator("section#journal")).toContainText(/\d+ entr(y|ies) in the journal/);

  await page.goto("/dashboard/feed/pages");
  await page.getByRole("tab", { name: "Journal" }).click();
  await expect(page).toHaveURL(/view=journal/);
  const link = page.getByRole("link", { name: new RegExp(title) });
  await expect(link).toContainText("First words");
  await expect(link).toContainText("#weather");
  await link.click();

  // The name shows whole, its day included.
  await expect(page.getByRole("textbox", { name: "Name" })).toHaveValue(name);
  const box = page.getByRole("textbox", { name: "Entry text" });
  await expect(box).toContainText("First words");
  // The front matter stays out of the editor, and the image shows.
  await expect(box).not.toContainText("tags:");
  const img = page.locator(`img[src*="${encodeURIComponent(image)}"]`);
  await expect(img).toBeVisible();
  expect(await img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBe(1);

  await box.getByText("First words").click();
  await page.keyboard.press("End");
  await page.keyboard.type(" and more written in Core");
  const file = path.join(journal, `${name}.md`);
  await expect
    .poll(async () => readFile(file, "utf8"), { timeout: 15_000 })
    .toBe(`---\ndate: 2024-01-01T9:05\ntags: [weather]\n---\n\nFirst words and more written in Core\n![[${image}]]\n`);

  // Renamed, the file is renamed.
  const titleBox = page.getByRole("textbox", { name: "Name" });
  await titleBox.fill(`${name} (renamed)`);
  await titleBox.press("Enter");
  await expect(page).toHaveURL(new RegExp(encodeURIComponent(`(renamed)`).replace(/[()]/g, "\\$&")));
  await expect.poll(async () => (await readdir(journal)).includes(`${name} (renamed).md`), { timeout: 15_000 }).toBe(true);
  expect((await readdir(journal)).includes(`${name}.md`)).toBe(false);
});

test("a new entry follows the template and lands in the folder", async ({ page }) => {
  expect((await page.request.put(`${api}/api/coreban/journal`, { data: { on: true } })).ok()).toBe(true);
  const title = unique("From Core");
  await page.goto("/dashboard/feed/pages?view=journal");
  await page.getByRole("button", { name: "New entry" }).click();
  await page.getByRole("dialog").getByRole("textbox", { name: "Title" }).fill(title);
  await page.getByRole("button", { name: "Start writing" }).click();
  await expect(page.getByRole("main").getByRole("textbox", { name: "Name" })).toHaveValue(`${today()} ${title}`);

  const file = path.join(journal, `${today()} ${title}.md`);
  await expect.poll(async () => readFile(file, "utf8").catch(() => ""), { timeout: 15_000 }).toMatch(
    /^---\ndate: \d{4}-\d{2}-\d{2}T\d{1,2}:\d{2}\ntags: \[\]\n---\n\n$/,
  );
  await page.keyboard.type("Written from the app");
  await expect.poll(async () => readFile(file, "utf8"), { timeout: 15_000 }).toMatch(/\n---\n\nWritten from the app$/);

  // The same title again the same day is refused.
  await page.getByRole("button", { name: "Back to the journal" }).click();
  await page.getByRole("button", { name: "New entry" }).click();
  await page.getByRole("dialog").getByRole("textbox", { name: "Title" }).fill(title);
  await page.getByRole("button", { name: "Start writing" }).click();
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText("already an entry");
});

test("an entry's date and tags are edited as properties, the rest kept", async ({ page }) => {
  expect((await page.request.put(`${api}/api/coreban/journal`, { data: { on: true } })).ok()).toBe(true);
  const title = unique("Old style");
  const name = `20220604 ${title}`;
  const file = path.join(journal, `${name}.md`);
  await writeFile(file, `---\nid: ${name}\naliases: []\ntags:\n  - Daily\ndate: 2022-06-04T14:37\n---\nBody\n`);

  await page.goto("/dashboard/feed/pages?view=journal");
  await page.getByRole("link", { name: new RegExp(title) }).click();
  // Folded into the line under the title until the icon opens them.
  const props = page.getByRole("region", { name: "Properties" });
  const icon = page.getByRole("button", { name: "Properties", exact: true });
  await expect(page.getByText("Jun 4, 2022 · 2:37 PM")).toBeVisible();
  await expect(page.getByRole("list", { name: "Tags" })).toHaveText("#Daily");
  await expect(props).toBeHidden();
  await expect(icon).toHaveAttribute("aria-expanded", "false");
  await icon.click();
  await expect(props.getByLabel("Date")).toHaveValue("2022-06-04T14:37");
  await expect(props).toContainText("#Daily");

  // A tag added and one taken away.
  const tag = props.getByRole("combobox", { name: "Tags" });
  await tag.fill("Memories");
  await tag.press("Enter");
  await props.getByRole("button", { name: "Remove tag Daily" }).click();
  await expect
    .poll(async () => readFile(file, "utf8"), { timeout: 15_000 })
    .toBe(`---\nid: ${name}\naliases: []\ntags:\n  - Memories\ndate: 2022-06-04T14:37\n---\nBody\n`);

  // A new day: the date changes, and the name's day and the id with it.
  const moved = `20220605 ${title}`;
  await props.getByLabel("Date").fill("2022-06-05T08:15");
  await props.getByLabel("Date").press("Enter");
  await expect(page.getByRole("textbox", { name: "Name" })).toHaveValue(moved, { timeout: 15_000 });
  const movedFile = path.join(journal, `${moved}.md`);
  await expect
    .poll(async () => readFile(movedFile, "utf8").catch(() => ""), { timeout: 15_000 })
    .toBe(`---\nid: ${moved}\naliases: []\ntags:\n  - Memories\ndate: 2022-06-05T08:15\n---\nBody\n`);
  expect((await readdir(journal)).includes(`${name}.md`)).toBe(false);
  await expect(page.getByText("Jun 5, 2022 · 8:15 AM")).toBeVisible();

  // Everything else, as text.
  await props.getByRole("button", { name: "Edit all properties as text" }).click();
  await props.getByRole("textbox", { name: "Front matter" }).fill(`id: ${moved}\naliases:\n  - Trip\ntags:\n  - Memories\ndate: 2022-06-05T08:15`);
  await props.getByRole("button", { name: "Save properties" }).click();
  await expect
    .poll(async () => readFile(movedFile, "utf8"), { timeout: 15_000 })
    .toBe(`---\nid: ${moved}\naliases:\n  - Trip\ntags:\n  - Memories\ndate: 2022-06-05T08:15\n---\nBody\n`);

  // The icon hides them again, and they open closed the next time.
  await icon.click();
  await expect(props).toBeHidden();
  await icon.click();
  await expect(props).toBeVisible();
  await page.reload();
  await expect(page.getByRole("list", { name: "Tags" })).toHaveText("#Memories");
  await expect(props).toBeHidden();
});

test("an entry edited offline waits in the queue and reaches its file once online", async ({ page, context, consoleErrors }) => {
  expect((await page.request.put(`${api}/api/coreban/journal`, { data: { on: true } })).ok()).toBe(true);
  const title = unique("Train ride");
  const name = `20240202 ${title}`;
  const file = path.join(journal, `${name}.md`);
  await writeFile(file, "---\ndate: 2024-02-02T8:00\ntags: []\n---\n\nOn the train\n");

  await page.goto("/dashboard/feed/pages?view=journal");
  await page.getByRole("link", { name: new RegExp(title) }).click();
  const box = page.getByRole("textbox", { name: "Entry text" });
  await expect(box).toContainText("On the train");

  await goOffline(context, page);
  await box.getByText("On the train").click();
  await page.keyboard.press("End");
  await page.keyboard.type(", no signal");
  await expect(page.getByRole("status").filter({ hasText: "Waiting to send" })).toBeVisible({ timeout: 10_000 });
  expect(await readFile(file, "utf8")).not.toContain("no signal");

  await goOnline(context);
  await expect.poll(async () => readFile(file, "utf8"), { timeout: 30_000 }).toContain("On the train, no signal");
  await expect(page.getByRole("status").filter({ hasText: /^Saved$/ })).toBeVisible({ timeout: 30_000 });

  const expected =
    /ERR_INTERNET_DISCONNECTED|Failed to fetch|\[vite\] failed to connect to websocket|access the `loopback` address space|more-private address space/;
  for (let i = consoleErrors.length - 1; i >= 0; i--) if (expected.test(consoleErrors[i])) consoleErrors.splice(i, 1);
});

test("an edit made offline follows an entry renamed in Obsidian meanwhile", async ({ page, context, consoleErrors }) => {
  expect((await page.request.put(`${api}/api/coreban/journal`, { data: { on: true } })).ok()).toBe(true);
  const title = unique("Before rename");
  const name = `20240303 ${title}`;
  await writeFile(path.join(journal, `${name}.md`), "---\ndate: 2024-03-03T8:00\ntags: []\n---\n\nStarted here\n");

  await page.goto("/dashboard/feed/pages?view=journal");
  await page.getByRole("link", { name: new RegExp(title) }).click();
  const box = page.getByRole("textbox", { name: "Entry text" });
  await expect(box).toContainText("Started here");

  await goOffline(context, page);
  await box.getByText("Started here").click();
  await page.keyboard.press("End");
  await page.keyboard.type(" and went on");
  await expect(page.getByRole("status").filter({ hasText: "Waiting to send" })).toBeVisible({ timeout: 10_000 });

  // Renamed in Obsidian while the edit waits.
  const moved = `20240303 ${title} renamed`;
  await rename(path.join(journal, `${name}.md`), path.join(journal, `${moved}.md`));

  await goOnline(context);
  await expect
    .poll(async () => readFile(path.join(journal, `${moved}.md`), "utf8"), { timeout: 30_000 })
    .toContain("Started here and went on");
  expect((await readdir(journal)).includes(`${name}.md`)).toBe(false);
  await expect(page.getByRole("textbox", { name: "Name" })).toHaveValue(moved, { timeout: 15_000 });

  const expected =
    /ERR_INTERNET_DISCONNECTED|Failed to fetch|\[vite\] failed to connect to websocket|access the `loopback` address space|more-private address space/;
  for (let i = consoleErrors.length - 1; i >= 0; i--) if (expected.test(consoleErrors[i])) consoleErrors.splice(i, 1);
});

test("an entry deleted offline leaves the list at once and moves to the trash once online", async ({ page, context, consoleErrors }) => {
  expect((await page.request.put(`${api}/api/coreban/journal`, { data: { on: true } })).ok()).toBe(true);
  const title = unique("To delete");
  const name = `20240404 ${title}`;
  await writeFile(path.join(journal, `${name}.md`), "---\ndate: 2024-04-04T8:00\ntags: []\n---\n\nSoon gone\n");

  await page.goto("/dashboard/feed/pages?view=journal");
  await page.getByRole("link", { name: new RegExp(title) }).click();
  await expect(page.getByRole("textbox", { name: "Entry text" })).toContainText("Soon gone");

  await goOffline(context, page);
  await page.getByRole("button", { name: "Entry actions" }).click();
  await page.getByRole("menuitem", { name: "Delete entry" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete entry" }).click();
  await expect(page).toHaveURL(/view=journal/);
  await expect(page.getByRole("link", { name: new RegExp(title) })).toHaveCount(0);
  expect((await readdir(journal)).includes(`${name}.md`)).toBe(true);

  await goOnline(context);
  await expect
    .poll(async () => (await readdir(path.join(journal, ".trash")).catch(() => [] as string[])).includes(`${name}.md`), { timeout: 30_000 })
    .toBe(true);
  expect((await readdir(journal)).includes(`${name}.md`)).toBe(false);
  await page.reload();
  await expect(page.getByRole("button", { name: "New entry" })).toBeVisible();
  await expect(page.getByRole("link", { name: new RegExp(title) })).toHaveCount(0);

  const expected =
    /ERR_INTERNET_DISCONNECTED|Failed to fetch|\[vite\] failed to connect to websocket|access the `loopback` address space|more-private address space/;
  for (let i = consoleErrors.length - 1; i >= 0; i--) if (expected.test(consoleErrors[i])) consoleErrors.splice(i, 1);
});

// A phone's video, past the 25 MB the journal once took (#258), attached
// from the text with / (#261), with room to write under it (#259).
test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("an entry takes a large video at the cursor, and a tap below it writes on", async ({ page }) => {
    expect((await page.request.put(`${api}/api/coreban/journal`, { data: { on: true } })).ok()).toBe(true);
    const title = unique("Big video");
    const name = `20240505 ${title}`;
    const file = path.join(journal, `${name}.md`);
    const image = `${name}-20240505090000000.png`;
    await writeFile(path.join(assets, image), PNG);
    await writeFile(file, `---\ndate: 2024-05-05T8:00\ntags: []\n---\n\nFilmed today\n![[${image}|2000]]`);
    await page.goto(`/dashboard/feed/journal/${encodeURIComponent(name)}`);
    await expect(page.locator(".cm-embed img")).toBeVisible();
    // An image as wide as the text brings no sideways scrollbar.
    expect(await page.locator(".cm-scroller").evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);

    // The entry ends in an image: a tap under it starts a line.
    const tapBelow = async () => {
      const end = page.locator(".cm-content > *").last();
      await end.evaluate((el) => el.scrollIntoView({ block: "center" }));
      const last = (await end.boundingBox())!;
      await page.touchscreen.tap(195, last.y + last.height + 40);
    };
    await tapBelow();
    await page.keyboard.type("/");
    await page.screenshot({ path: test.info().outputPath("slash-phone.png") });
    const choosing = page.waitForEvent("filechooser");
    await page.getByRole("option", { name: /Attach a file/ }).tap();
    const video = test.info().outputPath("clip.mp4");
    await writeFile(video, Buffer.alloc(60 << 20));
    await (await choosing).setFiles(video);
    await expect.poll(async () => readFile(file, "utf8"), { timeout: 40_000 }).toMatch(/\|2000\]\]\n!\[\[.+\.mp4\]\]\n$/);
    await expect(page.getByRole("alert")).toHaveCount(0);
    const saved = /!\[\[([^\]]+\.mp4)\]\]/.exec(await readFile(file, "utf8"))![1];
    expect((await stat(path.join(assets, saved))).size).toBe(60 << 20);
    expect((await readdir(assets)).filter((f) => f.endsWith(".tmp"))).toEqual([]);

    await tapBelow();
    await page.keyboard.type("Written under it");
    await expect.poll(async () => readFile(file, "utf8"), { timeout: 15_000 }).toMatch(/\.mp4\]\]\nWritten under it$/);
    await page.screenshot({ path: test.info().outputPath("below.png") });
    await rm(path.join(assets, saved));
  });
});

test("nobody but the holder reads the journal", async ({ page }) => {
  const off = await page.request.get(`${api}/api/coreban/journal/entries`);
  expect(off.status()).toBe(403);
  await page.goto("/dashboard/feed/pages");
  await expect(page.getByRole("tab", { name: "Journal" })).toHaveCount(0);
});
