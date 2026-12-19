import type { BrowserContext, Page } from "@playwright/test";

import { API_URL as api, expect, login, test } from "./fixtures";

// Expense and income notes: the record lives in corefinance, the note in
// coreban (coreban#16). Changes made "elsewhere" go straight to
// corefinance's API with the page's own session, as the Expenses page does.

const unique = (prefix: string) => `${prefix} ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

const feed = (page: Page) => page.getByRole("log", { name: "Feed" });
const noteItem = (page: Page, text: string) => feed(page).getByRole("listitem").filter({ hasText: text });
// The capture buttons above the chat box, not the "Budget" filter.
const captureButton = (page: Page, name: string) =>
  page.locator("form", { has: page.getByRole("textbox", { name: "New note" }) }).getByRole("button", { name, exact: true });

async function noteAction(page: Page, text: string, action: string) {
  await noteItem(page, text).getByRole("button", { name: "Note actions" }).click();
  await page.getByRole("menuitem", { name: action }).click();
}

// captureExpense types description into the chat box and saves it as an
// expense of amount through + Budget, returning the expense's id.
async function captureExpense(page: Page, description: string, amount: string): Promise<string> {
  await page.getByRole("textbox", { name: "New note" }).fill(description);
  await captureButton(page, "Budget").click();
  const dialog = page.getByRole("dialog", { name: "New expense" });
  await expect(dialog.getByLabel("What was it?")).toHaveValue(description);
  await dialog.getByLabel("Amount").fill(amount);
  const created = page.waitForResponse((r) => r.url().endsWith("/api/budget/expenses") && r.request().method() === "POST");
  await dialog.getByRole("button", { name: /^Add expense/ }).click();
  const { id } = await (await created).json();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("textbox", { name: "New note" })).toHaveText("", { useInnerText: true });
  return id;
}

const expenseStatus = async (page: Page, id: string) =>
  (await page.request.get(`${api}/api/budget/expenses/${id}`)).status();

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
  await page.goto("/dashboard/feed");
  await expect(page.getByRole("heading", { level: 1, name: "Feed" })).toBeVisible();
});

// coregateway#60: the note of a record just saved from the sheet flashes
// where it landed, then settles.
test("a record saved from + Budget flashes where its note lands", async ({ page }) => {
  const taxi = unique("Taxi");
  const id = await captureExpense(page, taxi, "180");
  try {
    await expect(noteItem(page, taxi)).toHaveClass(/feed-landed/);
    await expect(noteItem(page, taxi)).toBeInViewport();
    await expect(noteItem(page, taxi)).not.toHaveClass(/feed-landed/, { timeout: 4000 });
  } finally {
    await page.request.delete(`${api}/api/budget/expenses/${id}`);
  }
});

test("+ Budget captures an expense shown live; editing or deleting it elsewhere shows in its note", async ({ page }) => {
  const lunch = unique("Lunch");
  const id = await captureExpense(page, lunch, "250");
  await expect(noteItem(page, lunch)).toContainText("−₱250.00");

  // Edited on the Expenses page: the note shows the change.
  const current = await (await page.request.get(`${api}/api/budget/expenses/${id}`)).json();
  const res = await page.request.put(`${api}/api/budget/expenses/${id}`, {
    data: { ...current, description: `${lunch} with drinks`, amount: 320 },
  });
  expect(res.ok()).toBe(true);
  await page.reload();
  await expect(noteItem(page, `${lunch} with drinks`)).toContainText("₱320.00");

  // Deleted there: the note stays, "(deleted)", showing its last content,
  // and keeps it on the next load as its snapshot.
  expect((await page.request.delete(`${api}/api/budget/expenses/${id}`)).ok()).toBe(true);
  await page.reload();
  await expect(noteItem(page, `${lunch} with drinks`)).toContainText(`₱320.00 · ${lunch} with drinks (deleted)`);
  await page.evaluate(() => localStorage.removeItem("coreban.feed.shown"));
  await page.reload();
  await expect(noteItem(page, `${lunch} with drinks`)).toContainText(`₱320.00 · ${lunch} with drinks (deleted)`);
});

test("deleting an expense from its note names it, then leaves a deleted line that can be archived", async ({ page }) => {
  const taxi = unique("Taxi");
  const id = await captureExpense(page, taxi, "180");

  await noteAction(page, taxi, "Delete expense");
  const confirm = page.getByRole("alertdialog");
  await expect(confirm).toContainText(`Delete the expense “${taxi}” (₱180.00)`);
  await confirm.getByRole("button", { name: "Delete" }).click();
  await expect(noteItem(page, taxi)).toContainText(`₱180.00 · ${taxi} (deleted)`);
  expect(await expenseStatus(page, id)).toBe(404);

  await page.reload();
  await expect(noteItem(page, taxi)).toContainText(`₱180.00 · ${taxi} (deleted)`);
  await noteAction(page, taxi, "Archive");
  await expect(noteItem(page, taxi)).toHaveCount(0);
});

test("a live expense's note can't be erased; a deleted one's can, for good", async ({ page }) => {
  const snack = unique("Snack");
  // A second expense stays, so the Feed's sync has something to send.
  await captureExpense(page, unique("Bus"), "15");
  const id = await captureExpense(page, snack, "60");
  const actions = noteItem(page, snack).getByRole("button", { name: "Note actions" });

  // The sync would bring a live record's note back (coreban ADR-0005).
  await actions.click();
  await expect(page.getByRole("menuitem", { name: "Delete expense" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Permanently delete" })).toHaveCount(0);
  await page.keyboard.press("Escape");

  expect((await page.request.delete(`${api}/api/budget/expenses/${id}`)).ok()).toBe(true);
  await page.reload();
  await expect(noteItem(page, snack)).toContainText("(deleted)");
  await noteAction(page, snack, "Permanently delete");
  await page.getByRole("alertdialog").getByRole("button", { name: "Permanently delete" }).click();
  await expect(noteItem(page, snack)).toHaveCount(0);

  const synced = page.waitForResponse((r) => r.url().endsWith("/api/coreban/notes/sync"));
  await page.reload();
  await synced;
  await expect(feed(page)).toHaveAttribute("aria-busy", "false");
  await expect(noteItem(page, snack)).toHaveCount(0);
});

// coregateway#96: a record's delete waits in the queue, then applies with
// the note's last content; the record is gone once it has sent.
test("deleting a record offline queues it, then leaves the record gone and the note deleted", async ({
  page,
  context,
}) => {
  const coffee = unique("Coffee");
  const id = await captureExpense(page, coffee, "95");

  await goOffline(context, page);
  await noteAction(page, coffee, "Delete expense");
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await expect(noteItem(page, coffee)).toContainText("(deleted)");
  await expect(page.getByRole("button", { name: /1 waiting to send/ })).toBeVisible();
  expect(await expenseStatus(page, id)).toBe(200);

  await goOnline(context);
  await page.reload();
  await expect(page.getByRole("button", { name: /waiting to send/ })).toHaveCount(0, { timeout: 20_000 });
  await expect.poll(() => expenseStatus(page, id), { timeout: 20_000 }).toBe(404);
  await expect(noteItem(page, coffee)).toContainText(`₱95.00 · ${coffee} (deleted)`);
});

test("+ Budget switches to income, and tapping its note edits it in corefinance", async ({ page }) => {
  const salary = unique("Salary");
  await page.getByRole("textbox", { name: "New note" }).fill(salary);
  await captureButton(page, "Budget").click();
  await page.getByRole("radio", { name: "income" }).click();
  const dialog = page.getByRole("dialog", { name: "New income" });
  await expect(dialog.getByLabel("Where from?")).toHaveValue(salary);
  await dialog.getByLabel("Amount").fill("20000");
  await dialog.getByRole("button", { name: /^Add income/ }).click();
  await expect(dialog).toBeHidden();
  await expect(noteItem(page, salary)).toContainText("+₱20,000.00");

  await noteItem(page, salary).getByRole("button", { name: new RegExp(salary) }).click();
  const editor = page.getByRole("dialog", { name: "Edit income" });
  await editor.getByLabel("Where from?").fill(`${salary} (Nov)`);
  await editor.getByRole("button", { name: "Save changes" }).click();
  await expect(editor).toBeHidden();
  await expect(noteItem(page, `${salary} (Nov)`)).toContainText("₱20,000.00");

  await page.goto("/dashboard/budget/incomes");
  await expect(page.getByRole("main").getByText(`${salary} (Nov)`).first()).toBeVisible();
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("the capture buttons and the budget dialog fit a 390px screen", async ({ page }) => {
    const scrolls = () => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    for (const name of ["Reminder", "Card", "Budget"]) {
      await expect(captureButton(page, name)).toBeInViewport();
    }
    expect(await scrolls()).toBe(false);

    await captureButton(page, "Budget").click();
    const dialog = page.getByRole("dialog", { name: "New expense" });
    await expect(dialog.getByRole("radio", { name: "expense" })).toBeInViewport();
    const box = await dialog.boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(390);
    expect(await scrolls()).toBe(false);
  });
});

// coregateway#77: a reply to an expense's note quotes the expense as
// corefinance has it now.
test("a reply to an expense's note quotes the expense, live", async ({ page }) => {
  const lunch = unique("Lunch");
  const id = await captureExpense(page, lunch, "250");
  try {
    await noteItem(page, lunch).first().getByRole("button", { name: "Note actions" }).click();
    await page.getByRole("menuitem", { name: "Reply" }).click();
    await expect(page.getByRole("region", { name: "Replying to" })).toContainText(lunch);
    const why = unique("why so much");
    await page.getByRole("textbox", { name: "New note" }).fill(why);
    await page.getByRole("textbox", { name: "New note" }).press("Enter");
    const quote = noteItem(page, why).getByRole("figure", { name: "Replying to" });
    await expect(quote).toContainText(lunch);
    await expect(quote).toContainText("250");

    // Changed elsewhere: the quote follows the expense after a reload.
    const current = await (await page.request.get(`${api}/api/budget/expenses/${id}`)).json();
    const res = await page.request.put(`${api}/api/budget/expenses/${id}`, { data: { ...current, amount: 320 } });
    expect(res.ok()).toBe(true);
    await page.reload();
    await expect(noteItem(page, why).getByRole("figure", { name: "Replying to" })).toContainText("320");
  } finally {
    await page.request.delete(`${api}/api/budget/expenses/${id}`);
  }
});

// corefinance#35: an expense fronted for others shows its shares on its
// Feed card. Ticking one marks it paid: its reimbursement income gets a
// note of its own, and the card reads as the owner's cost.
test("an expense's shares tick off from its Feed card", async ({ page }) => {
  const description = unique("shared dinner");
  const created = await page.request.post(`${api}/api/budget/expenses`, {
    data: {
      amount: 1475,
      currency: "PHP",
      description,
      expense_date: new Date().toISOString().slice(0, 10),
      priority: "want",
      status: "posted",
      shares: [
        { name: "hannah", amount: 295 },
        { name: "maxy", amount: 295 },
      ],
    },
  });
  expect(created.ok()).toBe(true);
  const { id } = await created.json();
  try {
    await page.reload();
    // The expense's card, not its reimbursement's note, which names it too.
    const card = noteItem(page, description).filter({ has: page.getByRole("checkbox") });
    await expect(card.getByRole("checkbox", { name: /maxy owes/ })).toBeVisible();
    await expect(card).toContainText("₱1,475.00");

    await card.getByRole("checkbox", { name: /maxy owes/ }).click();
    await expect(card.getByRole("checkbox", { name: /maxy has paid/ })).toBeChecked();
    // The bill less maxy's share, with the bill struck beside it.
    await expect(card).toContainText("₱1,180.00");
    await expect(noteItem(page, `maxy: reimbursement for ${description}`)).toBeVisible();

    // Unticking asks first, then takes the reimbursement and its note away.
    await card.getByRole("checkbox", { name: /maxy has paid/ }).click();
    await card.getByRole("button", { name: "Unmark" }).click();
    await expect(card.getByRole("checkbox", { name: /maxy owes/ })).toBeVisible();
    await expect(noteItem(page, `maxy: reimbursement for ${description}`)).toHaveCount(0);
  } finally {
    await page.request.delete(`${api}/api/budget/expenses/${id}`);
  }
});

// A share ticks offline like any other write (ADR-0009): it shows paid at
// once, waits in the Outbox queue, and makes its reimbursement once online.
test("an expense's share ticks offline and is paid once the connection is back", async ({
  page,
  context,
  consoleErrors,
}) => {
  const description = unique("offline dinner");
  const created = await page.request.post(`${api}/api/budget/expenses`, {
    data: {
      amount: 900,
      currency: "PHP",
      description,
      expense_date: new Date().toISOString().slice(0, 10),
      priority: "want",
      status: "posted",
      shares: [{ name: "kim", amount: 300 }],
    },
  });
  expect(created.ok()).toBe(true);
  const { id, shares } = (await created.json()) as { id: string; shares: { id: string }[] };
  const share = `${api}/api/budget/expenses/${id}/shares/${shares[0].id}/paid`;
  const paid = async () =>
    ((await (await page.request.get(`${api}/api/budget/expenses/${id}`)).json()) as { shares: { paid: boolean }[] })
      .shares[0].paid;
  try {
    await page.reload();
    const card = noteItem(page, description).filter({ has: page.getByRole("checkbox") });
    await expect(card.getByRole("checkbox", { name: /kim owes/ })).toBeVisible();

    await goOffline(context, page);
    await card.getByRole("checkbox", { name: /kim owes/ }).click();
    await expect(card.getByRole("checkbox", { name: /kim has paid/ })).toBeChecked();
    await expect(card).toContainText("₱600.00");
    await expect(page.getByRole("button", { name: /1 waiting to send/ })).toBeVisible();
    expect(await paid()).toBe(false);

    await goOnline(context);
    await page.reload();
    await expect(page.getByRole("button", { name: /waiting to send/ })).toHaveCount(0, { timeout: 20_000 });
    await expect.poll(paid, { timeout: 20_000 }).toBe(true);
    await expect(noteItem(page, `kim: reimbursement for ${description}`)).toBeVisible({ timeout: 20_000 });
  } finally {
    await goOnline(context);
    // The reimbursement goes first: a paid share keeps the expense.
    await page.request.put(share, { data: { paid: false } });
    await page.request.delete(`${api}/api/budget/expenses/${id}`);
    const expected = /ERR_INTERNET_DISCONNECTED|Failed to fetch|\[vite\] failed to connect to websocket|access the `loopback` address space|more-private address space/;
    for (let i = consoleErrors.length - 1; i >= 0; i--) if (expected.test(consoleErrors[i])) consoleErrors.splice(i, 1);
  }
});

// Ticking a share and unticking it before either sends cancels out
// (coregateway#176): nothing is sent, and no reimbursement is made only to
// be deleted.
test("a share ticked and unticked offline sends nothing and makes no reimbursement", async ({
  page,
  context,
  consoleErrors,
}) => {
  const description = unique("offline lunch split");
  const created = await page.request.post(`${api}/api/budget/expenses`, {
    data: {
      amount: 600,
      currency: "PHP",
      description,
      expense_date: new Date().toISOString().slice(0, 10),
      priority: "want",
      status: "posted",
      shares: [{ name: "lee", amount: 200 }],
    },
  });
  expect(created.ok()).toBe(true);
  const { id } = (await created.json()) as { id: string };
  const reimbursements = async () => {
    const res = await page.request.get(`${api}/api/budget/incomes?page=1&page_size=1000`);
    const body = await res.json();
    const rows = (Array.isArray(body) ? body : body.data) as { description: string }[];
    return rows.filter((r) => r.description === `lee: reimbursement for ${description}`).length;
  };
  try {
    await page.reload();
    const card = noteItem(page, description).filter({ has: page.getByRole("checkbox") });
    await expect(card.getByRole("checkbox", { name: /lee owes/ })).toBeVisible();

    await goOffline(context, page);
    await card.getByRole("checkbox", { name: /lee owes/ }).click();
    await expect(card.getByRole("checkbox", { name: /lee has paid/ })).toBeChecked();
    await expect(page.getByRole("button", { name: /1 waiting to send/ })).toBeVisible();
    await card.getByRole("checkbox", { name: /lee has paid/ }).click();
    await card.getByRole("button", { name: "Unmark" }).click();
    await expect(card.getByRole("checkbox", { name: /lee owes/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /waiting to send/ })).toHaveCount(0);

    await goOnline(context);
    await page.reload();
    await expect(card.getByRole("checkbox", { name: /lee owes/ })).toBeVisible();
    expect(await reimbursements()).toBe(0);
  } finally {
    await goOnline(context);
    await page.request.delete(`${api}/api/budget/expenses/${id}`);
    const expected = /ERR_INTERNET_DISCONNECTED|Failed to fetch|\[vite\] failed to connect to websocket|access the `loopback` address space|more-private address space/;
    for (let i = consoleErrors.length - 1; i >= 0; i--) if (expected.test(consoleErrors[i])) consoleErrors.splice(i, 1);
  }
});

// keptTags tells, in the page, whether the device's last-seen data holds
// the tags list.
const keptTags = () =>
  new Promise<boolean>((resolve) => {
    const open = indexedDB.open("core-last-seen");
    open.onerror = () => resolve(false);
    open.onsuccess = () => {
      const all = open.result.transaction("last-seen", "readonly").objectStore("last-seen").getAll();
      all.onerror = () => resolve(false);
      all.onsuccess = () => resolve(JSON.stringify(all.result).includes('"tags","list"'));
    };
  });

// The categories and tags are read when the app opens, whatever page it
// opens on, and kept on the device, so a record made offline can pick from
// them even if the entry sheet never opened online here (ADR-0009).
test("an expense made offline picks from the categories and tags read when the app opened", async ({
  page,
  context,
  consoleErrors,
}) => {
  const tag = unique("trip").replace(" ", "-");
  const made = await page.request.post(`${api}/api/budget/tags`, { data: { name: tag } });
  expect(made.ok()).toBe(true);
  const { id: tagId } = await made.json();
  try {
    // A fresh device: nothing kept yet, and it opens on a page that reads
    // no budget data.
    await page.evaluate(() => indexedDB.deleteDatabase("core-last-seen"));
    await page.goto("/dashboard/kanban");
    await expect(page.getByRole("heading", { level: 1, name: "Boards" })).toBeVisible();
    // Wait until the device has kept the tags it read.
    await expect.poll(() => page.evaluate(keptTags), { timeout: 15_000 }).toBe(true);

    await goOffline(context, page);
    await page.goto("/dashboard/feed");
    await expect(page.getByRole("heading", { level: 1, name: "Feed" })).toBeVisible();
    await page.getByRole("textbox", { name: "New note" }).fill(unique("offline taxi"));
    await captureButton(page, "Budget").click();
    const dialog = page.getByRole("dialog", { name: "New expense" });
    await expect(dialog.getByRole("button", { name: "food", exact: true })).toBeVisible();
    await dialog.getByRole("button", { name: `#${tag}` }).click();
    await expect(dialog.getByRole("button", { name: `#${tag}` })).toHaveAttribute("aria-pressed", "true");
    await dialog.getByRole("button", { name: "Close", exact: true }).click();
  } finally {
    await goOnline(context);
    await page.request.delete(`${api}/api/budget/tags/${tagId}`);
    const expected = /ERR_INTERNET_DISCONNECTED|Failed to fetch|\[vite\] failed to connect to websocket|access the `loopback` address space|more-private address space/;
    for (let i = consoleErrors.length - 1; i >= 0; i--) if (expected.test(consoleErrors[i])) consoleErrors.splice(i, 1);
  }
});
