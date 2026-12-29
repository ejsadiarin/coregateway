import type { Page } from "@playwright/test";

import { API_URL, expect, login, test } from "./fixtures";

// A note made a page (#134) is read and edited on its own screen; the Feed
// shows it as a card that opens it (#291).

const unique = (prefix: string) => `${prefix} ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

const feed = (page: Page) => page.getByRole("log", { name: "Feed" });
const noteItem = (page: Page, text: string) => feed(page).getByRole("listitem").filter({ hasText: text });

async function post(page: Page, text: string) {
  const box = page.getByRole("textbox", { name: "New note" });
  await box.fill(text);
  // A phone's Enter types a line break; Send posts anywhere.
  await page.getByRole("button", { name: "Send" }).click();
  // The Feed shows the markdown formatted, its marks gone.
  await expect(noteItem(page, text.split("\n")[0].replace(/\*/g, ""))).toBeVisible();
}

async function noteAction(page: Page, text: string, action: string) {
  await noteItem(page, text).getByRole("button", { name: "Note actions" }).click();
  await page.getByRole("menuitem", { name: action, exact: true }).click();
}

async function pageAction(page: Page, action: string) {
  await page.getByRole("button", { name: "Page actions" }).click();
  await page.getByRole("menuitem", { name: action, exact: true }).click();
}

test.beforeEach(async ({ page }) => {
  await login(page);
  await page.goto("/dashboard/feed");
  await expect(page.getByRole("heading", { level: 1, name: "Feed" })).toBeVisible();
});

test("a note made a page opens on its own, edits there, and goes back to a note", async ({ page }) => {
  const title = unique("Lean Six Sigma");
  await post(page, `**${title}**\n\nDefine\n- Project Charter\n- Pareto first`);

  await noteAction(page, title, "Make a page");
  await expect(page).toHaveURL(/\/dashboard\/feed\/pages\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  const box = page.getByRole("textbox", { name: "Page text" });
  await expect(box).toContainText("Project Charter");

  // Back in the Feed it is a card: its title and the first of its text.
  await page.getByRole("button", { name: "Back to the Feed" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Feed" })).toBeVisible();
  const card = noteItem(page, title);
  await expect(card.getByText("**")).toHaveCount(0);
  await expect(card.getByText("Pareto first")).toBeVisible();
  await card.getByRole("link", { name: `Open page: ${title}` }).click();

  // Edited in place, it saves by itself, and stays edited after a reload.
  await box.fill("Measure\n- top 20%");
  await expect(page.getByRole("status").filter({ hasText: /^Saved$/ })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  await expect(box).toContainText("top 20%");
  await expect(page.getByRole("button", { name: "Edit" })).toHaveCount(0);

  // Turned into a note, it is whole in the Feed again.
  await pageAction(page, "Turn into a note");
  // It asks first: Cancel keeps the page.
  const confirm = page.getByRole("alertdialog", { name: "Turn this page into a note?" });
  await confirm.getByRole("button", { name: "Cancel" }).click();
  await expect(confirm).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  await pageAction(page, "Turn into a note");
  await confirm.getByRole("button", { name: "Turn into a note" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Feed" })).toBeVisible();
  await expect(noteItem(page, title).getByRole("listitem").filter({ hasText: "top 20%" })).toBeVisible();
  await expect(noteItem(page, title).getByRole("link", { name: "Open page" })).toHaveCount(0);
});

test("a page's link opens it straight away, and a missing one says so", async ({ page }) => {
  const title = unique("Reading list");
  await post(page, `${title}\nbook one`);
  await noteAction(page, title, "Make a page");
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  const url = page.url();

  await page.goto(url);
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  await page.getByRole("button", { name: "Back to the Feed" }).click();
  await expect(page).toHaveURL(/\/dashboard\/feed$/);

  await page.goto("/dashboard/feed/pages/00000000-0000-4000-8000-000000000000");
  await expect(page.getByRole("heading", { name: "This page isn't here" })).toBeVisible();
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("a page reads full width and goes back to the Feed", async ({ page }) => {
    const title = unique("Phone page");
    await post(page, `${title}\nfirst line of the body`);
    await noteAction(page, title, "Make a page");
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(page.getByText("first line of the body")).toBeInViewport();
    await page.getByRole("button", { name: "Back to the Feed" }).click();
    await expect(noteItem(page, title).getByRole("link", { name: "Open page" })).toBeVisible();
    // Its menu opens it too.
    await noteAction(page, title, "Open page");
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  });
});

// Offline, making a page waits in the Outbox queue (ADR-0009) and the page
// opens from the Feed's own copy. As in outbox.spec.ts, the dev server has
// no service worker, so page loads are let through while /api fails.
test("a page made offline opens at once and is a page once online", async ({ page, context, consoleErrors }) => {
  const title = unique("Offline page");
  await post(page, `${title}\nwritten on a train`);

  const web = new URL(page.url()).origin;
  await context.route(
    (url) => url.origin === web,
    async (route) => route.fulfill({ response: await route.fetch() }),
  );
  await context.setOffline(true);
  await noteAction(page, title, "Make a page");
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  await expect(page.getByText("written on a train")).toBeVisible();

  await context.setOffline(false);
  await context.unrouteAll({ behavior: "ignoreErrors" });
  await page.getByRole("button", { name: "Back to the Feed" }).click();
  await expect(page.getByRole("button", { name: /waiting to send/ })).toHaveCount(0, { timeout: 20_000 });
  await page.reload();
  await expect(noteItem(page, title).getByRole("link", { name: "Open page" })).toBeVisible();

  const expected =
    /ERR_INTERNET_DISCONNECTED|Failed to fetch|\[vite\] failed to connect to websocket|access the `loopback` address space|more-private address space|Note not found/;
  for (let i = consoleErrors.length - 1; i >= 0; i--) if (expected.test(consoleErrors[i])) consoleErrors.splice(i, 1);
});

// A page holds more than a note (#138): past a note's length (an admin's 12,000) it
// stays a page.
test("a long page saves past a note's length and can't be a note again", async ({ page }) => {
  const title = unique("Handbook");
  await post(page, `${title}\nintro`);
  await noteAction(page, title, "Make a page");
  const box = page.getByRole("textbox", { name: "Page text" });
  await expect(box).toContainText("intro");

  const long = "lorem ipsum dolor sit amet ".repeat(500);
  await box.fill(long);
  await expect(page.getByRole("status").filter({ hasText: /^Saved$/ })).toBeVisible();
  await page.getByRole("button", { name: "Page actions" }).click();
  await expect(page.getByRole("menuitem", { name: "Delete page" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Turn into a note" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.reload();
  await expect(box).toContainText("lorem ipsum dolor sit amet ".repeat(5).trim());

  await page.getByRole("button", { name: "Back to the Feed" }).click();
  const card = noteItem(page, title);
  await expect(card.getByRole("link", { name: `Open page: ${title}` })).toContainText("11 min read");
  // However long the page, its card is not.
  expect((await card.boundingBox())!.height).toBeLessThan(320);
});

// A draft too long for a note says so, and can be sent as a page.
test("a draft past a note's length warns, and sends as a page", async ({ page }) => {
  const title = unique("Long draft");
  const box = page.getByRole("textbox", { name: "New note" });
  await box.fill(`${title}\n${"consectetur adipiscing elit ".repeat(440)}`);
  const warning = page.getByRole("alert").filter({ hasText: "Too long for a note" });
  await expect(warning).toContainText("/ 12,000 characters");
  await expect(page.getByRole("button", { name: "Send", exact: true })).toBeDisabled();

  await warning.getByRole("button", { name: "Send as a page" }).click();
  await expect(warning).toHaveCount(0);
  await expect(box).toHaveText("");
  const card = noteItem(page, title);
  await card.getByRole("link", { name: `Open page: ${title}` }).click();
  const text = page.getByRole("textbox", { name: "Page text" });
  // All of it, past a note's length.
  await expect(text).toContainText("consectetur adipiscing elit ".repeat(430).trim());
});

// An admin's note holds 12,000 characters (#284): over everyone else's 4,000
// it still sends as a note.
test("an admin's note past 4,000 characters sends as a note", async ({ page }) => {
  const title = unique("Long note");
  await post(page, `${title}\n${"consectetur adipiscing elit ".repeat(200)}the end`);
  const card = noteItem(page, title);
  await expect(card).toContainText("the end");
  await expect(card.getByRole("link", { name: /Open page/ })).toHaveCount(0);
  await page.reload();
  await expect(noteItem(page, title)).toContainText("the end");
});

// Wide code scrolls inside its bubble, never the whole Feed (#284).
for (const [name, width] of [["a phone", 390], ["a desktop", 1440]] as const) {
  test(`wide code and tables stay inside their bubble on ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const title = unique("Wide code");
    const wide = "scripts/backup-install ended in ALL GOOD ".repeat(12);
    await post(page, `${title}\n\n\`\`\`\n${wide}\n\`\`\`\n\n| a | b |\n| - | - |\n| ${"x".repeat(300)} | y |`);
    const fits = async () => {
      const pre = noteItem(page, title).locator("pre");
      await expect(pre).toBeVisible();
      expect(await pre.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
      expect(await feed(page).evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
    };
    await fits();
    await noteAction(page, title, "Make a page");
    await page.getByRole("button", { name: "Back to the Feed" }).click();
    await expect(noteItem(page, title).getByRole("link", { name: /Open page/ })).toBeVisible();
    expect(await feed(page).evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
  });
}

// Pages (#135): every page on a page of its own, each a way to it.
test("Pages lists every page, finds one, and opens it", async ({ page }) => {
  const title = unique("Study notes");
  const plain = unique("not a page");
  await post(page, `${title}\nchapter one`);
  await post(page, plain);
  await noteAction(page, title, "Make a page");
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();

  await page.goto("/dashboard/feed/pages");
  await expect(page.getByRole("heading", { level: 1, name: /Pages/ })).toBeVisible();
  const list = page.getByRole("list", { name: "Pages" });
  await expect(list.getByRole("link", { name: new RegExp(title) })).toBeVisible();
  await expect(list.getByRole("link", { name: new RegExp(plain) })).toHaveCount(0);

  await page.getByRole("searchbox", { name: "Find a page" }).fill(title.split(" ").pop()!);
  await expect(list.getByRole("link")).toHaveCount(1);
  await list.getByRole("link", { name: new RegExp(title) }).click();
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  await page.getByRole("button", { name: "Back to Pages" }).click();
  await expect(page).toHaveURL(/\/dashboard\/feed\/pages$/);
});

// New page (#143): a page started from Pages, written in, and in the Feed.
test("New page on Pages starts a page that shows in the Feed", async ({ page }) => {
  const title = unique("Fresh page");
  await page.goto("/dashboard/feed/pages");
  await page.getByRole("button", { name: "New page" }).click();
  await expect(page).toHaveURL(/\/dashboard\/feed\/pages\/[0-9a-f-]{36}$/);
  const box = page.getByRole("textbox", { name: "Page text" });
  const titleBox = page.getByRole("textbox", { name: "Page title" });
  await expect(titleBox).toBeFocused();
  await expect(titleBox).toHaveValue("");
  // Enter goes from the title to the content.
  await page.keyboard.type(`${title}\nfirst thoughts`);
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: /^Saved$/ })).toBeVisible();
  await expect(titleBox).toHaveValue(title);
  await expect(box).toHaveText("first thoughts");

  await page.getByRole("button", { name: "Back to Pages" }).click();
  await expect(page.getByRole("list", { name: "Pages" }).getByRole("link", { name: new RegExp(title) })).toBeVisible();
  await page.goto("/dashboard/feed");
  const card = noteItem(page, title);
  await expect(card.getByText("first thoughts")).toBeVisible();
  await expect(card.getByRole("img", { name: "Page" })).toBeVisible();
});

// The title and the content are apart (#260): either can be written first.
test("a page takes content before it has a title", async ({ page }) => {
  const words = unique("words first");
  await page.goto("/dashboard/feed/pages");
  await page.getByRole("button", { name: "New page" }).click();
  const titleBox = page.getByRole("textbox", { name: "Page title" });
  const box = page.getByRole("textbox", { name: "Page text" });
  await expect(titleBox).toBeFocused();
  const text = async () => {
    const id = page.url().split("/").pop();
    return ((await (await page.request.get(`${API_URL}/api/coreban/notes/${id}`)).json()) as { text: string }).text;
  };

  // A click well under the empty content is enough to write there.
  const area = (await box.boundingBox())!;
  await page.mouse.click(area.x + area.width / 2, area.y + 300);
  await page.keyboard.type(words);
  await expect.poll(text).toBe(`Untitled page\n${words}`);
  await page.reload();
  await expect(box).toHaveText(words);
  await expect(titleBox).toHaveValue("");

  // Titled later, renamed, and cleared: the content stays the content.
  await titleBox.click();
  await page.keyboard.type("Untitled page no more");
  await expect.poll(text).toBe(`Untitled page no more\n${words}`);
  await titleBox.fill("");
  await expect.poll(text).toBe(`Untitled page\n${words}`);
  await expect(box).toHaveText(words);
});

// Jump to Feed (#144): from a page to its note in the Feed, flashed there.
test("Jump to Feed opens the Feed at the page's note", async ({ page }) => {
  const title = unique("Jump page");
  await post(page, `${title}\nbody`);
  await noteAction(page, title, "Make a page");
  await page.getByRole("button", { name: "Back to the Feed" }).click();
  await noteItem(page, title).getByRole("link", { name: `Open page: ${title}` }).click();
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  // More notes after it than the Feed first loads (50), so it has to load
  // back to the page. Through the API: typed one by one they take longer
  // than the test has (coregateway#239).
  const after = await Promise.all(
    Array.from({ length: 55 }, async (_, i) => {
      const res = await page.request.post(`${API_URL}/api/coreban/notes`, { data: { text: unique(`after ${i}`) } });
      expect(res.ok()).toBe(true);
      return ((await res.json()) as { id: string }).id;
    }),
  );
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();

  await pageAction(page, "Jump to Feed");
  await expect(page.getByRole("heading", { level: 1, name: "Feed" })).toBeVisible();
  const item = noteItem(page, title);
  await expect(item).toHaveClass(/feed-landed/);
  await expect(item).toBeInViewport();
  for (const id of after) await page.request.delete(`${API_URL}/api/coreban/notes/${id}`);
});

// Putting a page away (#290): from its own screen, and from the Pages list by
// a swipe or a hold on a phone, and a button or right-click with a mouse.
const newPage = async (page: Page, title: string, body = "body") => {
  const res = await page.request.post(`${API_URL}/api/coreban/notes`, { data: { text: title } });
  const { id } = (await res.json()) as { id: string };
  // A page first: only one may be longer than a note.
  await page.request.patch(`${API_URL}/api/coreban/notes/${id}`, { data: { page: true } });
  const long = await page.request.patch(`${API_URL}/api/coreban/notes/${id}`, { data: { text: `${title}\n${body}`, base: title } });
  expect(long.ok()).toBe(true);
  return id;
};
const stored = async (page: Page, id: string) => page.request.get(`${API_URL}/api/coreban/notes/${id}`);
const row = (page: Page, title: string) => page.getByRole("list", { name: "Pages" }).getByRole("link", { name: new RegExp(title) });

test("a page is deleted from its own screen, however long, and nothing brings it back", async ({ page }) => {
  const title = unique("Too long to be a note");
  const id = await newPage(page, title, "lorem ipsum ".repeat(1500));
  await page.goto("/dashboard/feed/pages");
  await row(page, title).click();
  // An edit still unsaved when it goes isn't sent after it.
  const box = page.getByRole("textbox", { name: "Page title" });
  await box.fill(`${title} edited`);
  await pageAction(page, "Delete page");
  const ask = page.getByRole("alertdialog", { name: "Delete this page?" });
  await expect(ask).toContainText(title);
  await ask.getByRole("button", { name: "Delete page" }).click();
  await expect(page).toHaveURL(/\/dashboard\/feed\/pages$/);
  await expect(row(page, title)).toHaveCount(0);
  await expect.poll(async () => (await stored(page, id)).status()).toBe(404);
  await page.waitForTimeout(1200);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: /Pages/ })).toBeVisible();
  await expect(row(page, title)).toHaveCount(0);
  await expect(page.getByRole("button", { name: /couldn't be sent|waiting to send/ })).toHaveCount(0);
});

test("with a mouse, a page in the list has its menu on a button and on right-click", async ({ page }) => {
  const title = unique("Mouse page");
  const id = await newPage(page, title);
  await page.goto("/dashboard/feed/pages");
  await row(page, title).hover();
  await page.getByRole("button", { name: `Actions for ${title}` }).click();
  await page.getByRole("menuitem", { name: "Archive" }).click();
  await expect(row(page, title)).toHaveCount(0);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(row(page, title)).toBeVisible();
  await row(page, title).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Delete page" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Archive instead" }).click();
  await expect(row(page, title)).toHaveCount(0);
  await expect.poll(async () => ((await (await stored(page, id)).json()) as { archived_at: string | null }).archived_at).toBeTruthy();
});

test.describe("on a phone's Pages list", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("swiping a page left asks to delete it, and holding it opens its menu", async ({ page }) => {
    const title = unique("Swiped page");
    const id = await newPage(page, title);
    await page.goto("/dashboard/feed/pages");
    const at = (await row(page, title).boundingBox())!;
    const [x, y] = [at.x + at.width * 0.8, at.y + at.height / 2];
    const touch = await page.context().newCDPSession(page);
    const send = (type: "touchStart" | "touchMove" | "touchEnd", dx = 0) =>
      touch.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x: x + dx, y }] });
    const swipe = async (far: number) => {
      await send("touchStart");
      for (let i = 1; i <= 8; i++) await send("touchMove", (far * i) / 8);
      await send("touchEnd");
    };
    const ask = page.getByRole("alertdialog", { name: "Delete this page?" });
    // Not far enough: it springs back, and isn't opened either.
    await swipe(-50);
    await page.waitForTimeout(600);
    await expect(ask).toHaveCount(0);
    await expect(page).toHaveURL(/\/pages$/);
    await swipe(-180);
    await expect(ask).toBeVisible();
    await ask.getByRole("button", { name: "Cancel" }).click();
    await expect(row(page, title)).toBeVisible();

    await page.waitForTimeout(600);
    await send("touchStart");
    await expect(page.getByRole("menuitem", { name: "Delete page" })).toBeVisible();
    await send("touchEnd");
    await expect(page).toHaveURL(/\/pages$/);
    await page.getByRole("menuitem", { name: "Delete page" }).click();
    await ask.getByRole("button", { name: "Delete page" }).click();
    await expect(row(page, title)).toHaveCount(0);
    await expect.poll(async () => (await stored(page, id)).status()).toBe(404);
  });
});
