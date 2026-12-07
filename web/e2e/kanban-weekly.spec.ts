import type { BrowserContext, Page } from "@playwright/test";

import { API_URL as api, addCard, column, deleteBoard, expect, login, newBoard, test, switchToWeekly } from "./fixtures";

const waitingCount = (page: Page) => page.getByRole("button", { name: /waiting to send|couldn't send/ });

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

test.beforeEach(async ({ page }) => {
  await login(page);
});

// A board switched to weekly shows one week at a time, with its other
// cards in the Backlog (coreban ADR-0008).
test("a weekly board plans a backlog card into next week", async ({ page }) => {
  const name = await newBoard(page, "Weekly");
  const main = page.getByRole("main");
  await addCard(page, "Already here");

  await switchToWeekly(page);
  await expect(main.getByRole("button", { name: "Weekly" })).toHaveAttribute("aria-pressed", "true");
  const weeks = main.getByRole("navigation", { name: "Weeks" });
  await expect(weeks).toContainText("This week");
  // The week by its days and its place in the year (coregateway#130).
  await expect(weeks).toContainText(/[A-Z][a-z]{2} \d{1,2} – [A-Z][a-z]{2} \d{1,2}/);
  await expect(weeks).toContainText(/week \d{1,2} of 5[23], \d{4}/);
  // Switching plans the board's cards into this week: it looks the same.
  await expect(column(page, "Todo", "Todo").getByText("Already here", { exact: true })).toBeVisible();

  // A card added to the Backlog isn't on this week's board.
  await main.getByRole("button", { name: /^Backlog/ }).click();
  const backlog = page.getByRole("dialog", { name: "Backlog" });
  await backlog.getByRole("textbox", { name: "New backlog card" }).fill("Someday idea");
  await backlog.getByRole("button", { name: "Add" }).click();
  await expect(backlog.getByRole("list", { name: "Backlog cards" })).toContainText("Someday idea");
  await page.keyboard.press("Escape");
  await expect(main.getByText("Someday idea", { exact: true })).toHaveCount(0);

  // Next week, plan it in from the Backlog.
  await weeks.getByRole("button", { name: "Next week" }).click();
  await expect(weeks).not.toContainText("This week");
  await expect(main.getByText("Already here", { exact: true })).toHaveCount(0);
  await main.getByRole("button", { name: /^Backlog/ }).click();
  await backlog.getByRole("button", { name: /^Plan Someday idea into / }).click();
  await expect(backlog.getByText("Nothing in the Backlog.")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(column(page, "Todo", "Todo").getByText("Someday idea", { exact: true })).toBeVisible();

  // It stays there after a reload, and isn't in this week.
  await page.reload();
  await expect(column(page, "Todo", "Todo").getByText("Someday idea", { exact: true })).toBeVisible();
  await main.getByRole("button", { name: "This week" }).click();
  await expect(column(page, "Todo", "Todo").getByText("Already here", { exact: true })).toBeVisible();
  await expect(main.getByText("Someday idea", { exact: true })).toHaveCount(0);

  // The card editor plans it back to the Backlog.
  await main.getByText("Already here", { exact: true }).click();
  const editor = page.getByRole("dialog", { name: "Edit card" });
  await editor.getByRole("combobox", { name: "Week" }).click();
  await page.getByRole("option", { name: "Backlog" }).click();
  await editor.getByRole("button", { name: "Save" }).click();
  await expect(editor).toBeHidden();
  await expect(main.getByText("Already here", { exact: true })).toHaveCount(0);

  // A past week is a record: nothing can be added to it.
  await page.getByRole("navigation", { name: "Weeks" }).getByRole("button", { name: "Previous week" }).click();
  await expect(main.getByText(/A past week is a record/)).toBeVisible();
  await expect(main.getByRole("button", { name: "New card" })).toHaveCount(0);

  await deleteBoard(page, name);
});

test("a continuous board looks as it did", async ({ page }) => {
  const name = await newBoard(page, "Continuous");
  const main = page.getByRole("main");
  await expect(main.getByRole("button", { name: "Weekly" })).toHaveAttribute("aria-pressed", "false");
  await expect(main.getByRole("navigation", { name: "Weeks" })).toHaveCount(0);
  await expect(main.getByRole("button", { name: /^Backlog/ })).toHaveCount(0);
  await deleteBoard(page, name);
});

// Planning goes through the Outbox: a card planned to the Backlog with no
// connection leaves the week at once and reaches coreban once online.
test("planning a card works offline", async ({ page, context, consoleErrors }) => {
  const name = await newBoard(page, "Weekly offline");
  const boardId = page.url().split("/").pop()!;
  const main = page.getByRole("main");
  await switchToWeekly(page);
  await expect(main.getByRole("navigation", { name: "Weeks" })).toBeVisible();
  await addCard(page, "Plan me later");
  await expect(waitingCount(page)).toHaveCount(0, { timeout: 20_000 });

  try {
    await goOffline(context, page);
    await main.getByText("Plan me later", { exact: true }).click();
    const editor = page.getByRole("dialog", { name: "Edit card" });
    await editor.getByRole("combobox", { name: "Week" }).click();
    await page.getByRole("option", { name: "Backlog" }).click();
    await editor.getByRole("button", { name: "Save" }).click();
    await expect(editor).toBeHidden();
    await expect(main.getByText("Plan me later", { exact: true })).toHaveCount(0);
    await expect(waitingCount(page)).toHaveText(/1 waiting to send/);
    await main.getByRole("button", { name: /^Backlog/ }).click();
    await expect(page.getByRole("dialog", { name: "Backlog" }).getByRole("list")).toContainText("Plan me later");
    await page.keyboard.press("Escape");
  } finally {
    await goOnline(context);
  }
  // The count can blink out while the item is sending: coreban is the
  // judge of when it landed.
  await expect
    .poll(
      async () => {
        const res = await page.request.get(`${api}/api/coreban/boards/${boardId}/cards?backlog=true`);
        return ((await res.json()) as { title: string }[]).map((k) => k.title);
      },
      { timeout: 20_000 },
    )
    .toEqual(["Plan me later"]);
  for (let i = consoleErrors.length - 1; i >= 0; i--) {
    if (/ERR_INTERNET_DISCONNECTED|Failed to fetch|websocket|address space|status of 50\d/.test(consoleErrors[i])) {
      consoleErrors.splice(i, 1);
    }
  }

  await deleteBoard(page, name);
});

// A backlog card due in the week shown is flagged, and one tap pulls it in;
// its due stays as it was.
test("a backlog card due this week is flagged and pulled in", async ({ page }) => {
  const name = await newBoard(page, "Due strip");
  const main = page.getByRole("main");
  await switchToWeekly(page);
  await expect(main.getByRole("navigation", { name: "Weeks" })).toBeVisible();

  await main.getByRole("button", { name: /^Backlog/ }).click();
  const backlog = page.getByRole("dialog", { name: "Backlog" });
  await backlog.getByRole("textbox", { name: "New backlog card" }).fill("Renew passport");
  await backlog.getByRole("button", { name: "Add" }).click();
  // Opening a backlog card gives it a due today.
  await backlog.getByRole("button", { name: "Renew passport", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "Edit card" });
  await editor.getByRole("combobox", { name: "Due" }).click();
  await page.getByRole("option", { name: "Date", exact: true }).click();
  const today = await page.evaluate(() => new Date().toLocaleDateString("en-CA"));
  await editor.getByLabel("Day").fill(today);
  await editor.getByRole("button", { name: "Save" }).click();
  await expect(editor).toBeHidden();

  const strip = main.getByRole("region", { name: "Due this week, not planned" });
  await expect(strip).toContainText("Renew passport");
  await strip.getByRole("button", { name: /^Pull Renew passport into / }).click();
  await expect(strip).toHaveCount(0);
  const todo = column(page, "Todo", "Todo");
  await expect(todo.getByText("Renew passport", { exact: true })).toBeVisible();
  await expect(todo.getByRole("button", { name: /Renew passport.*Due / })).toBeVisible();

  await deleteBoard(page, name);
});

// A week has a goal set from the week board, and a Week review with its
// cards in groups and a retro note.
test("a week's goal, review and retro note", async ({ page }) => {
  const name = await newBoard(page, "Review");
  const main = page.getByRole("main");
  await switchToWeekly(page);
  await expect(main.getByRole("navigation", { name: "Weeks" })).toBeVisible();

  await main.getByRole("button", { name: "Set a goal" }).click();
  await main.getByRole("textbox", { name: /^Goal for / }).fill("Ship weekly boards");
  await main.getByRole("button", { name: "Save goal" }).click();
  await expect(main.getByText("Ship weekly boards")).toBeVisible();

  await addCard(page, "Write the docs");
  await addCard(page, "Fix the badge");
  await main.getByText("Fix the badge", { exact: true }).click();
  const editor = page.getByRole("dialog", { name: "Edit card" });
  await editor.getByRole("combobox", { name: "Column" }).click();
  await page.getByRole("option", { name: /^Done/ }).click();
  await editor.getByRole("button", { name: "Cancel" }).click();
  await expect(editor).toBeHidden();
  await expect(column(page, "Done", "Done").getByText("Fix the badge", { exact: true })).toBeVisible();

  await main.getByRole("button", { name: "Review" }).click();
  const review = page.getByRole("dialog", { name: "Week review" });
  await expect(review).toContainText("Ship weekly boards");
  await expect(review.getByRole("region", { name: /^Completed/ })).toContainText("Fix the badge");
  await expect(review.getByRole("region", { name: /^Completed/ })).toContainText("1");
  await expect(review.getByRole("region", { name: /^Remaining/ })).toContainText("Write the docs");
  await review.getByRole("textbox", { name: "Retro note" }).fill("Docs slipped behind the badge.");
  await review.getByRole("button", { name: "Save note" }).click();
  await expect(review.getByRole("status")).toHaveText("Saved.");

  // The open review is in the URL: a reload opens it again, and Back
  // closes it onto the board.
  await page.reload();
  await expect(review.getByRole("textbox", { name: "Retro note" })).toHaveValue("Docs slipped behind the badge.");
  await page.goBack();
  await expect(review).toBeHidden();
  await expect(main.getByRole("navigation", { name: "Weeks" })).toBeVisible();

  await deleteBoard(page, name);
});

test("a week goal saves offline", async ({ page, context }) => {
  const name = await newBoard(page, "Goal offline");
  const boardId = page.url().split("/").pop()!;
  const main = page.getByRole("main");
  await switchToWeekly(page);
  await expect(main.getByRole("navigation", { name: "Weeks" })).toBeVisible();
  await expect(waitingCount(page)).toHaveCount(0, { timeout: 20_000 });

  try {
    await goOffline(context, page);
    await main.getByRole("button", { name: "Set a goal" }).click();
    await main.getByRole("textbox", { name: /^Goal for / }).fill("Rest");
    await main.getByRole("button", { name: "Save goal" }).click();
    await expect(main.getByText("Rest", { exact: true })).toBeVisible();
    await expect(waitingCount(page)).toHaveText(/1 waiting to send/);
  } finally {
    await goOnline(context);
  }
  await expect
    .poll(
      async () => {
        const res = await page.request.get(`${api}/api/coreban/boards/this-week`);
        const thisWeek = (await res.json()) as { boards: { id: string; goal: string | null }[] };
        return thisWeek.boards.find((b) => b.id === boardId)?.goal;
      },
      { timeout: 20_000 },
    )
    .toBe("Rest");

  await deleteBoard(page, name);
});

// Switching a board to weekly offers its plan and review reminders, once;
// switching back and forth adds none twice.
test("switching to weekly offers plan and review reminders", async ({ page }) => {
  const name = await newBoard(page, "Nudges");
  const main = page.getByRole("main");
  const offer = page.getByRole("dialog", { name: "Add weekly reminders?" });
  const weeklyButton = main.getByRole("button", { name: "Weekly" });
  const reminders = async () => {
    const res = await page.request.get(`${api}/api/coreban/reminders`);
    return ((await res.json()) as { id: string; message: string }[]).filter((r) => r.message.endsWith(`: ${name}`));
  };

  try {
    // Declining adds nothing.
    await weeklyButton.click();
    await offer.getByRole("button", { name: "Not now" }).click();
    await expect(offer).toBeHidden();
    expect(await reminders()).toEqual([]);

    // Back to continuous offers nothing; weekly again offers both.
    await weeklyButton.click();
    await expect(weeklyButton).toHaveAttribute("aria-pressed", "false");
    await expect(offer).toBeHidden();
    await weeklyButton.click();
    await expect(offer.getByRole("list", { name: "Reminders to add" })).toContainText(`Plan your week: ${name}`);
    await expect(offer).toContainText(`Review your week: ${name}`);
    await offer.getByRole("button", { name: "Add reminders" }).click();
    await expect(offer).toBeHidden();
    await expect.poll(async () => (await reminders()).map((r) => r.message).sort(), { timeout: 20_000 }).toEqual([
      `Plan your week: ${name}`,
      `Review your week: ${name}`,
    ]);

    // They are ordinary reminders, in the list like any other.
    await page.goto("/dashboard/kanban/reminders");
    await expect(page.getByRole("main")).toContainText(`Plan your week: ${name}`);
    await page.goBack();

    // Switching again offers nothing: both are there.
    await weeklyButton.click();
    await expect(weeklyButton).toHaveAttribute("aria-pressed", "false");
    await weeklyButton.click();
    await expect(weeklyButton).toHaveAttribute("aria-pressed", "true");
    await expect(main.getByRole("navigation", { name: "Weeks" })).toBeVisible();
    await expect(offer).toBeHidden();
    expect(await reminders()).toHaveLength(2);
  } finally {
    // The e2e account's reminder cap is low: leave none behind.
    for (const r of await reminders()) await page.request.delete(`${api}/api/coreban/reminders/${r.id}`);
  }
  await deleteBoard(page, name);
});

test("the weekly reminders can be added offline", async ({ page, context, consoleErrors }) => {
  const name = await newBoard(page, "Nudges offline");
  const reminders = async () => {
    const res = await page.request.get(`${api}/api/coreban/reminders`);
    return ((await res.json()) as { id: string; message: string }[]).filter((r) => r.message.endsWith(`: ${name}`));
  };
  try {
    await goOffline(context, page);
    await page.getByRole("main").getByRole("button", { name: "Weekly" }).click();
    const offer = page.getByRole("dialog", { name: "Add weekly reminders?" });
    await offer.getByRole("button", { name: "Add reminders" }).click();
    await expect(offer).toBeHidden();
  } finally {
    await goOnline(context);
  }
  try {
    await expect.poll(async () => (await reminders()).length, { timeout: 30_000 }).toBe(2);
  } finally {
    for (const r of await reminders()) await page.request.delete(`${api}/api/coreban/reminders/${r.id}`);
  }
  for (let i = consoleErrors.length - 1; i >= 0; i--) {
    if (/ERR_INTERNET_DISCONNECTED|Failed to fetch|websocket|address space|status of 50\d/.test(consoleErrors[i])) {
      consoleErrors.splice(i, 1);
    }
  }
  await deleteBoard(page, name);
});
