import type { BrowserContext, Page } from "@playwright/test";

import { API_URL as api, expect, login, newBoard, test } from "./fixtures";

// Reminders through the Outbox queue (coregateway#98, ADR-0009): a reminder
// made offline shows at once, survives a reload, and reaches coreban once
// online. One on a card waits for the card.

test.describe.configure({ timeout: 90_000 });

const unique = (prefix: string) => `${prefix} ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const waitingCount = (page: Page) => page.getByRole("button", { name: /waiting to send|couldn't send/ });

const tomorrowAt = () => {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}T09:00`;
};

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
  const known =
    /ERR_INTERNET_DISCONNECTED|Failed to fetch|\[vite\] failed to connect to websocket|access the `loopback` address space|more-private address space|status of 50\d/;
  for (let i = errors.length - 1; i >= 0; i--) if (known.test(errors[i])) errors.splice(i, 1);
}

async function remindersOnServer(page: Page): Promise<{ id: string; message: string; card: { id: string } | null }[]> {
  const res = await page.request.get(`${api}/api/coreban/reminders`);
  expect(res.ok()).toBe(true);
  return res.json();
}

test("a reminder made offline shows at once and syncs once", async ({ page, context, consoleErrors }) => {
  await login(page);
  await page.goto("/dashboard/kanban/reminders");
  await expect(page.getByRole("heading", { level: 1, name: "Reminders" })).toBeVisible();
  const message = unique("Renew the cert");
  await goOffline(context, page);

  try {
    await page.getByRole("button", { name: "New reminder" }).click();
    const dialog = page.getByRole("dialog", { name: "New reminder" });
    await dialog.getByLabel("Message").fill(message);
    await dialog.getByLabel("When").fill(tomorrowAt());
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(dialog).toBeHidden();
    // The list, not the calendar beside it, which shows titles too (#151).
    await expect(page.getByRole("listitem").filter({ hasText: message })).toBeVisible();
    await expect(page.getByText("Waiting to send.", { exact: true })).toBeVisible();
    await expect(waitingCount(page)).toHaveText(/1 waiting to send/);

    // Closing and opening the page keeps it.
    await page.reload();
    await expect(page.getByRole("listitem").filter({ hasText: message })).toBeVisible();
    await expect(page.getByText("Waiting to send.", { exact: true })).toBeVisible();

    await goOnline(context);
    await page.reload();
    await expect
      .poll(async () => (await remindersOnServer(page)).some((r) => r.message === message), { timeout: 20_000 })
      .toBe(true);
    await expect(waitingCount(page)).toHaveCount(0);
    await expect(page.getByRole("listitem").filter({ hasText: message })).toBeVisible();
  } finally {
    await goOnline(context);
    for (const r of await remindersOnServer(page)) {
      if (r.message === message) await page.request.delete(`${api}/api/coreban/reminders/${r.id}`);
    }
  }
  dropNoise(consoleErrors);
});

test("a reminder on a card made offline waits for the card", async ({ page, context, consoleErrors }) => {
  await login(page);
  await newBoard(page, "reminder card");
  const boardId = page.url().split("/").pop()!;
  const title = unique("Card needing a nudge");
  const message = unique("Nudge me");
  await expect(waitingCount(page)).toHaveCount(0, { timeout: 20_000 });

  try {
    await goOffline(context, page);
    await page.getByRole("main").getByRole("button", { name: "New card" }).click();
    const dialog = page.getByRole("dialog", { name: "New card" });
    await dialog.getByRole("textbox", { name: "Title" }).fill(title);
    await dialog.getByRole("button", { name: "Create" }).click();
    await expect(page.getByRole("main").getByText(title, { exact: true })).toBeVisible();
    await page.getByRole("main").getByText(title, { exact: true }).click();

    const editor = page.getByRole("dialog", { name: "Edit card" });
    // With no due, Reminder opens the picker; one with a message of its own
    // is under Repeat.
    await editor.getByRole("button", { name: "Reminder", exact: true }).click();
    await editor.getByRole("button", { name: "Repeat…" }).click();
    await editor.getByLabel("Message (the card's title if empty)").fill(message);
    await editor.getByLabel("When").fill(tomorrowAt());
    await editor.getByRole("button", { name: "Add", exact: true }).click();
    await expect(editor.getByRole("region", { name: "Reminders" }).getByText(message)).toBeVisible();

    // The open card is in the URL, so a reload opens it again.
    await page.reload();
    const again = page.getByRole("dialog", { name: "Edit card" });
    await expect(again.getByRole("region", { name: "Reminders" }).getByText(message)).toBeVisible();

    await goOnline(context);
    // A page goOffline served can't reach the API until it loads again
    // (offline.spec.ts); the queue then sends the card, then its reminder.
    await page.reload();
    await expect
      .poll(
        async () => {
          const res = await page.request.get(`${api}/api/coreban/boards/${boardId}`);
          if (!res.ok()) return null;
          const board = await res.json();
          return (board.columns as { cards: { id: string; title: string }[] }[])
            .flatMap((c) => c.cards)
            .find((k) => k.title === title)?.id;
        },
        { timeout: 20_000 },
      )
      .toBeTruthy();
    const cardId = (await page.request.get(`${api}/api/coreban/boards/${boardId}`).then((r) => r.json())).columns
      .flatMap((c: { cards: { id: string; title: string }[] }) => c.cards)
      .find((k: { title: string }) => k.title === title).id;
    await expect
      .poll(
        async () =>
          (await remindersOnServer(page)).some((r) => r.message === message && r.card?.id === cardId),
        { timeout: 20_000 },
      )
      .toBe(true);
  } finally {
    await goOnline(context);
    if (boardId) await page.request.delete(`${api}/api/coreban/boards/${boardId}`);
  }
  dropNoise(consoleErrors);
});
