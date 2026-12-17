import type { BrowserContext, Page } from "@playwright/test";

import { API_URL as api, boardOption, column, drag, expect, holdToConfirm, login, newBoard, test } from "./fixtures";

// Kanban through the Outbox queue (coregateway#97, ADR-0009): cards move
// and edit with no connection, survive a reload, and reach coreban once
// online. A board made offline opens with its default columns, so cards can
// be added before coreban has the board.

const unique = (prefix: string) => `${prefix} ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const waitingCount = (page: Page) => page.getByRole("button", { name: /waiting to send|couldn't send/ });

const cardButton = (page: Page, title: string) =>
  page.getByRole("main").getByRole("button", { name: new RegExp(`^${title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`) });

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

async function boardOnServer(page: Page, id: string) {
  const res = await page.request.get(`${api}/api/coreban/boards/${id}`);
  expect(res.ok()).toBe(true);
  return (await res.json()) as {
    name: string;
    columns: { name: string; status: string; cards: { id: string; title: string; description: string; column_id: string }[] }[];
  };
}

test("a card moves and edits offline, survives a reload, and syncs once", async ({
  page,
  context,
  consoleErrors,
}) => {
  await login(page);
  const boardName = await newBoard(page, "offline kanban");
  const boardId = page.url().split("/").pop()!;
  const title = unique("Move me");
  const edited = `${title} edited`;

  try {
    await page.getByRole("main").getByRole("button", { name: "New card" }).click();
    const dialog = page.getByRole("dialog", { name: "New card" });
    await dialog.getByRole("textbox", { name: "Title" }).fill(title);
    await dialog.getByRole("button", { name: "Create" }).click();
    await expect(cardButton(page, title)).toBeVisible();
    await expect(waitingCount(page)).toHaveCount(0, { timeout: 20_000 });

    await goOffline(context, page);
    const doing = await column(page, "Doing", "In progress").boundingBox();
    await drag(page, cardButton(page, title), {
      x: doing!.x + doing!.width / 2,
      y: doing!.y + doing!.height / 2,
    });
    await expect(column(page, "Doing", "In progress").getByText(title, { exact: true })).toBeVisible();
    await expect(waitingCount(page)).toHaveText(/1 waiting to send/);

    await cardButton(page, title).click();
    const editor = page.getByRole("dialog", { name: "Edit card" });
    await editor.getByLabel("Title").fill(edited);
    await editor.getByRole("textbox", { name: "Description" }).fill("written offline");
    await editor.getByRole("button", { name: "Close", exact: true }).click();
    await expect(editor).toBeHidden();
    await expect(column(page, "Doing", "In progress").getByText(edited, { exact: true })).toBeVisible();

    // Closing and opening the board keeps the queued move and edit.
    await page.reload();
    await expect(column(page, "Doing", "In progress").getByText(edited, { exact: true })).toBeVisible();

    await goOnline(context);
    await page.reload();
    await expect(column(page, "Doing", "In progress").getByText(edited, { exact: true })).toBeVisible();
    // The queue loads after the reload; wait for what it sent, not the count.
    await expect
      .poll(
        async () => {
          const b = await boardOnServer(page, boardId);
          return b.columns.find((c) => c.status === "in_progress")?.cards.find((k) => k.title === edited)?.description;
        },
        { timeout: 20_000 },
      )
      .toBe("written offline");
    await expect(waitingCount(page)).toHaveCount(0);

    const board = await boardOnServer(page, boardId);
    expect(board.name).toBe(boardName);
  } finally {
    await goOnline(context);
    await page.request.delete(`${api}/api/coreban/boards/${boardId}`);
  }
  dropNoise(consoleErrors);
});

test("a column, a label and a card delete queue offline", async ({ page, context, consoleErrors }) => {
  await login(page);
  await newBoard(page, "offline labels");
  const boardId = page.url().split("/").pop()!;
  const title = unique("Labeled card");
  const label = unique("urgent");

  try {
    await page.getByRole("main").getByRole("button", { name: "New card" }).click();
    const dialog = page.getByRole("dialog", { name: "New card" });
    await dialog.getByRole("textbox", { name: "Title" }).fill(title);
    await dialog.getByRole("button", { name: "Create" }).click();
    await expect(cardButton(page, title)).toBeVisible();
    await expect(waitingCount(page)).toHaveCount(0, { timeout: 20_000 });

    await goOffline(context, page);
    await page.getByRole("button", { name: "Add column" }).click();
    const columnDialog = page.getByRole("dialog", { name: "Add column" });
    await columnDialog.getByLabel("Name").fill("Review");
    await columnDialog.getByRole("button", { name: "Add" }).click();
    await expect(column(page, "Review", "In progress")).toBeVisible();

    await boardOption(page, "Labels");
    const labelsDialog = page.getByRole("dialog", { name: "Labels" });
    await labelsDialog.getByLabel("New label").fill(label);
    await labelsDialog.getByRole("button", { name: "Add", exact: true }).click();
    await expect(labelsDialog.getByText(label, { exact: true })).toBeVisible();
    await page.keyboard.press("Escape");

    await cardButton(page, title).click();
    const editor = page.getByRole("dialog", { name: "Edit card" });
    await editor.getByRole("button", { name: label, exact: true }).click();
    await editor.getByRole("button", { name: "Close", exact: true }).click();
    await expect(page.getByRole("main").getByText(label, { exact: true })).toBeVisible();

    await cardButton(page, title).click();
    const again = page.getByRole("dialog", { name: "Edit card" });
    // In the editor, holding is the confirmation (DESIGN §4).
    await holdToConfirm(page, again.getByRole("button", { name: "Hold to delete" }));
    await expect(cardButton(page, title)).toHaveCount(0);

    await page.reload();
    await expect(column(page, "Review", "In progress")).toBeVisible();
    await expect(cardButton(page, title)).toHaveCount(0);

    await goOnline(context);
    await page.reload();
    await expect
      .poll(
        async () => {
          const b = await boardOnServer(page, boardId);
          return {
            review: b.columns.some((c) => c.name === "Review"),
            card: b.columns.some((c) => c.cards.some((k) => k.title === title)),
          };
        },
        { timeout: 20_000 },
      )
      .toEqual({ review: true, card: false });
    const labels = (await (await page.request.get(`${api}/api/coreban/boards/${boardId}/labels`)).json()) as {
      name: string;
    }[];
    expect(labels.map((l) => l.name)).toContain(label);
  } finally {
    await goOnline(context);
    if (boardId) await page.request.delete(`${api}/api/coreban/boards/${boardId}`);
  }
  dropNoise(consoleErrors);
});

test("a board and its cards made offline open at once and sync once", async ({ page, context, consoleErrors }) => {
  await login(page);
  await page.goto("/dashboard/kanban");
  await expect(page.getByRole("heading", { level: 1, name: "Boards" })).toBeVisible();
  // The new-board form comes with the boards list: wait for it before the
  // connection goes.
  await expect(page.getByLabel("New board")).toBeVisible();
  await goOffline(context, page);

  const name = unique("offline board");
  const title = unique("First card");
  let boardId = "";
  try {
    await page.getByLabel("New board").fill(name);
    await page.getByRole("main").getByRole("button", { name: "Create" }).click();
    await page.getByRole("main").getByText(name, { exact: true }).click();
    boardId = page.url().split("/").pop()!;
    // Its default columns are here before coreban has the board.
    await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
    for (const [col, status] of [
      ["Todo", "Todo"],
      ["Doing", "In progress"],
      ["Done", "Done"],
    ] as const) {
      await expect(column(page, col, status)).toBeVisible();
    }

    await page.getByRole("main").getByRole("button", { name: "New card" }).click();
    const dialog = page.getByRole("dialog", { name: "New card" });
    await dialog.getByRole("textbox", { name: "Title" }).fill(title);
    await dialog.getByRole("button", { name: "Create" }).click();
    await expect(column(page, "Todo", "Todo").getByText(title, { exact: true })).toBeVisible();
    // The board and its first card both wait.
    await expect(waitingCount(page)).toHaveText(/2 waiting to send/);

    await page.reload();
    await expect(column(page, "Todo", "Todo").getByText(title, { exact: true })).toBeVisible();

    await goOnline(context);
    await page.reload();
    await expect(column(page, "Todo", "Todo").getByText(title, { exact: true })).toBeVisible();
    // Wait for the board and its card to reach coreban, past the queue load.
    // Until then it isn't found, which is a reason to look again, not to fail.
    await expect(async () => {
      expect((await boardOnServer(page, boardId)).columns[0]?.cards.map((k) => k.title)).toContain(title);
    }).toPass({ timeout: 20_000 });
    await expect(waitingCount(page)).toHaveCount(0);

    const board = await boardOnServer(page, boardId);
    expect(board.name).toBe(name);
    expect(board.columns.map((c) => [c.name, c.status])).toEqual([
      ["Todo", "todo"],
      ["Doing", "in_progress"],
      ["Done", "done"],
    ]);
  } finally {
    await goOnline(context);
    if (boardId) await page.request.delete(`${api}/api/coreban/boards/${boardId}`);
  }
  dropNoise(consoleErrors);
});
