import type { BrowserContext, Page } from "@playwright/test";

import { expect, login, test } from "./fixtures";

// The Outbox queue (coregateway#93, ADR-0009): a note or reply posted with
// no connection shows at once, waiting to send, is kept across a reload,
// and reaches coreban once, when the connection is back.
//
// As in offline.spec.ts, the e2e web is the dev server with no service
// worker, so goOffline stands in for it: page loads still reach the web,
// while every /api request fails the way it does with no connection.

const unique = (prefix: string) => `${prefix} ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const feed = (page: Page) => page.getByRole("log", { name: "Feed" });
const noteItem = (page: Page, text: string) => feed(page).getByRole("listitem").filter({ hasText: text });
const composer = (page: Page) => page.getByRole("textbox", { name: "New note" });
const waitingCount = (page: Page) => page.getByRole("button", { name: /waiting to send|couldn't send/ });

async function post(page: Page, text: string) {
  await composer(page).fill(text);
  await composer(page).press("Enter");
  await expect(composer(page)).toHaveValue("");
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
    /ERR_INTERNET_DISCONNECTED|Failed to fetch|\[vite\] failed to connect to websocket|access the `loopback` address space|status of 400/;
  for (let i = errors.length - 1; i >= 0; i--) {
    if (expected.test(errors[i])) errors.splice(i, 1);
  }
}

test("a note and a reply posted offline wait, survive a reload, and send once online", async ({
  page,
  context,
  consoleErrors,
}) => {
  await login(page);
  await page.goto("/dashboard/feed");
  await expect(feed(page)).toBeVisible();

  await goOffline(context, page);
  const first = unique("offline shopping list");
  const reply = unique("and bread");
  await post(page, first);
  await expect(noteItem(page, first)).toBeVisible();
  await expect(noteItem(page, first).getByText("Waiting to send", { exact: false })).toBeAttached();

  await noteItem(page, first).hover();
  await noteItem(page, first).getByRole("button", { name: "Reply" }).click();
  await post(page, reply);
  await expect(noteItem(page, reply)).toBeVisible();
  await expect(waitingCount(page)).toHaveText(/2 waiting to send/);

  // Closing and opening the app keeps them.
  await page.reload();
  await expect(noteItem(page, first)).toHaveCount(2); // the note, and the reply quoting it
  await expect(noteItem(page, reply)).toBeVisible();
  await expect(waitingCount(page)).toHaveText(/2 waiting to send/);

  await goOnline(context);
  await page.reload();
  await expect(waitingCount(page)).toHaveCount(0);
  await expect(noteItem(page, first)).toHaveCount(2); // the note, and the reply quoting it
  await expect(noteItem(page, reply)).toHaveCount(1);

  // coreban has each exactly once.
  await page.reload();
  await expect(noteItem(page, reply)).toHaveCount(1);
  await expect(noteItem(page, reply).getByText(first)).toBeVisible();
  dropOfflineNoise(consoleErrors);
});

test("a note coreban refuses waits as couldn't send, with Retry and Discard", async ({ page, consoleErrors }) => {
  await login(page);
  await page.goto("/dashboard/feed");
  await expect(feed(page)).toBeVisible();

  let refuse = true;
  await page.route("**/api/coreban/notes", async (route) => {
    if (route.request().method() === "POST" && refuse) {
      return route.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ error: "not today" }) });
    }
    return route.fallback();
  });
  const text = unique("refused note");
  await post(page, text);
  await expect(page.getByRole("alert").filter({ hasText: "Couldn't send: not today" })).toBeVisible();
  await expect(page.getByRole("button", { name: /1 couldn't send/ })).toBeVisible();

  refuse = false;
  await page.getByRole("alert").filter({ hasText: "not today" }).getByRole("button", { name: "Retry" }).click();
  await expect(waitingCount(page)).toHaveCount(0);
  await expect(noteItem(page, text)).toBeVisible();

  refuse = true;
  const dropped = unique("dropped note");
  await post(page, dropped);
  await page.getByRole("alert").filter({ hasText: "not today" }).getByRole("button", { name: "Discard" }).click();
  await expect(noteItem(page, dropped)).toHaveCount(0);
  await expect(waitingCount(page)).toHaveCount(0);
  dropOfflineNoise(consoleErrors);
});

test("signing out with a note waiting warns first", async ({ page, context, consoleErrors }) => {
  await login(page);
  await page.goto("/dashboard/feed");
  await expect(feed(page)).toBeVisible();
  await goOffline(context, page);
  const text = unique("not sent yet");
  await post(page, text);
  await goOnline(context);
  // Online again, but hold the note back so it is still waiting.
  await page.route("**/api/coreban/notes", (route) =>
    route.request().method() === "POST" ? route.abort("internetdisconnected") : route.fallback(),
  );

  await page.getByRole("button", { name: "Account" }).click();
  await page.getByRole("menuitem", { name: "Logout" }).click();
  const warning = page.getByRole("alertdialog");
  await expect(warning).toContainText("1 item hasn't sent");
  await warning.getByRole("button", { name: "Stay signed in" }).click();
  await expect(page).toHaveURL(/\/dashboard\/feed/);
  await expect(noteItem(page, text)).toBeVisible();

  await page.getByRole("button", { name: "Account" }).click();
  await page.getByRole("menuitem", { name: "Logout" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Sign out anyway" }).click();
  await expect(page).toHaveURL(/\/login/);
  dropOfflineNoise(consoleErrors);
});
