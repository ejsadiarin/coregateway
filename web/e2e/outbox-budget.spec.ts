import type { BrowserContext, Page } from "@playwright/test";

import { API_URL as api, expect, login, test } from "./fixtures";

// Expenses and incomes in the Outbox queue (coregateway#95, ADR-0009): a
// record added with no connection shows at once in its list, waiting to
// send, and reaches corefinance once, with its Feed note after it, when
// the connection is back. As in outbox.spec.ts, goOffline stands in for
// the service worker the dev server doesn't have.

const unique = (prefix: string) => `${prefix} ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const waitingCount = (page: Page) => page.getByRole("button", { name: /waiting to send|couldn't send/ });
const row = (page: Page, description: string) =>
  page.getByRole("main").getByRole("button").filter({ hasText: description });

const today = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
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

function dropOfflineNoise(errors: string[]) {
  const expected =
    /ERR_INTERNET_DISCONNECTED|Failed to fetch|\[vite\] failed to connect to websocket|access the `loopback` address space|more-private address space|status of 50\d/;
  for (let i = errors.length - 1; i >= 0; i--) {
    if (expected.test(errors[i])) errors.splice(i, 1);
  }
}

async function addExpense(page: Page, description: string, amount: number, currency = "PHP") {
  await page.getByRole("button", { name: "Expense", exact: true }).filter({ visible: true }).click();
  const dialog = page.getByRole("dialog", { name: "New expense" });
  await dialog.getByLabel("Amount").fill(String(amount));
  if (currency !== "PHP") await dialog.getByLabel("Currency").selectOption(currency);
  await dialog.getByLabel("What was it?").fill(description);
  await dialog.getByRole("button", { name: /^Add expense/ }).click();
  await expect(dialog).toBeHidden();
}

// expensesNamed lists corefinance's expenses with this description.
async function expensesNamed(page: Page, description: string) {
  const res = await page.request.get(`${api}/api/budget/expenses?page=1&page_size=1000`);
  expect(res.ok()).toBe(true);
  const body = await res.json();
  const rows = (Array.isArray(body) ? body : body.data) as { id: string; description: string }[];
  return rows.filter((r) => r.description === description);
}

async function cleanUp(page: Page, description: string) {
  for (const e of await expensesNamed(page, description)) {
    await page.request.delete(`${api}/api/budget/expenses/${e.id}`);
  }
}

test.beforeEach(async ({ page }) => {
  await login(page);
  await page.goto("/dashboard/budget/expenses");
  await expect(page.getByRole("heading", { level: 1, name: "Expenses" })).toBeVisible();
});

test("an expense added offline shows at once, and it and its note arrive once online", async ({
  page,
  context,
  consoleErrors,
}) => {
  const description = unique("offline lunch");
  try {
    await goOffline(context, page);
    await addExpense(page, description, 275);
    await expect(row(page, description)).toBeVisible();
    await expect(row(page, description).getByRole("img", { name: "Waiting to send" })).toBeVisible();
    await expect(waitingCount(page)).toHaveText(/1 waiting to send/);

    // Its details say what happens next, and it can be edited in the queue.
    await row(page, description).click();
    const details = page.getByRole("dialog", { name: description });
    await expect(details.getByRole("status")).toContainText("Waiting to send");
    await expect(details.getByRole("button", { name: "Edit" })).toBeVisible();
    await page.keyboard.press("Escape");

    // Closing and opening the app keeps it.
    await page.reload();
    await expect(row(page, description).getByRole("img", { name: "Waiting to send" })).toBeVisible();

    await goOnline(context);
    await page.reload();
    await expect(waitingCount(page)).toHaveCount(0, { timeout: 20_000 });
    await expect(row(page, description)).toHaveCount(1);
    await expect(row(page, description).getByRole("img", { name: "Waiting to send" })).toHaveCount(0);
    expect(await expensesNamed(page, description)).toHaveLength(1);

    // Its note is in the Feed once, after the record.
    await page.goto("/dashboard/feed");
    await page.getByRole("group", { name: "Show" }).getByRole("button", { name: "Budget" }).click();
    const note = page.getByRole("log", { name: "Feed" }).getByRole("listitem").filter({ hasText: description });
    await expect(note).toHaveCount(1, { timeout: 20_000 });
    await page.reload();
    await expect(note).toHaveCount(1);
  } finally {
    await goOnline(context);
    await cleanUp(page, description);
  }
  dropOfflineNoise(consoleErrors);
});

// coregateway#102: a record added offline shows its Feed note at once,
// waiting where its sync will put it; online there is exactly one.
test("an expense added offline from the Feed shows its note at once", async ({ page, context, consoleErrors }) => {
  const description = unique("offline feed lunch");
  const feed = page.getByRole("log", { name: "Feed" });
  const note = feed.getByRole("listitem").filter({ hasText: description });
  try {
    await page.goto("/dashboard/feed");
    await expect(page.getByRole("heading", { level: 1, name: "Feed" })).toBeVisible();
    await goOffline(context, page);

    await page.getByRole("textbox", { name: "New note" }).fill(description);
    const budget = page
      .locator("form", { has: page.getByRole("textbox", { name: "New note" }) })
      .getByRole("button", { name: "Budget", exact: true });
    await budget.click();
    const dialog = page.getByRole("dialog", { name: "New expense" });
    await expect(dialog.getByLabel("What was it?")).toHaveValue(description);
    await dialog.getByLabel("Amount").fill("275");
    await dialog.getByRole("button", { name: /^Add expense/ }).click();
    await expect(dialog).toBeHidden();

    // Its note is in the Feed at once, where its sync will put it.
    await expect(note).toHaveCount(1);
    await expect(note).toContainText("−₱275.00");
    await expect(note.getByText("Waiting to send", { exact: false })).toBeVisible();
    await page.getByRole("group", { name: "Show" }).getByRole("button", { name: "Budget" }).click();
    await expect(note).toHaveCount(1);

    // Opening it shows the queued record's details, editable in the queue.
    await note.getByRole("button", { name: new RegExp(description) }).click();
    const details = page.getByRole("dialog", { name: description });
    await expect(details.getByRole("status")).toContainText("Waiting to send");
    await expect(details.getByRole("button", { name: "Edit" })).toBeVisible();
    await page.keyboard.press("Escape");

    // Closing and opening the app keeps it.
    await page.reload();
    await expect(note.getByText("Waiting to send", { exact: false })).toBeVisible();

    await goOnline(context);
    await page.reload();
    await expect(waitingCount(page)).toHaveCount(0, { timeout: 20_000 });
    await expect(note).toHaveCount(1);
    await expect(note.getByText("Waiting to send", { exact: false })).toHaveCount(0);
    expect(await expensesNamed(page, description)).toHaveLength(1);

    await page.reload();
    await expect(note).toHaveCount(1);
  } finally {
    await goOnline(context);
    await cleanUp(page, description);
  }
  dropOfflineNoise(consoleErrors);
});

// coregateway#104: a tag made in the sheet while offline gets the web's
// id, and the record's tag link waits for it.
test("a new tag made offline is created once online and links its record", async ({
  page,
  context,
  consoleErrors,
}) => {
  const description = unique("tagged lunch");
  const tagName = `tag${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  let tagId: string | undefined;
  try {
    await goOffline(context, page);
    await page.getByRole("button", { name: "Expense", exact: true }).filter({ visible: true }).click();
    const dialog = page.getByRole("dialog", { name: "New expense" });
    await dialog.getByLabel("Amount").fill("12");
    await dialog.getByLabel("What was it?").fill(description);
    await dialog.getByRole("button", { name: "New tag" }).click();
    await dialog.getByLabel("New tag").fill(tagName);
    await dialog.getByLabel("New tag").press("Enter");
    await expect(dialog.getByText(tagName, { exact: false })).toBeVisible();
    await dialog.getByRole("button", { name: /^Add expense/ }).click();
    await expect(dialog).toBeHidden();
    // The ledger counts the record; its tag and tag link wait with it.
    await expect(waitingCount(page)).toHaveText(/1 waiting to send/);

    await goOnline(context);
    await page.reload();
    await expect(waitingCount(page)).toHaveCount(0, { timeout: 20_000 });

    await expect
      .poll(
        async () => {
          const body = await (await page.request.get(`${api}/api/budget/tags`)).json();
          const tags = (Array.isArray(body) ? body : body.data) as { id: string; name: string }[];
          tagId = tags.find((t) => t.name === tagName)?.id;
          return tagId;
        },
        { timeout: 20_000 },
      )
      .toBeTruthy();
    await expect
      .poll(() => expensesNamed(page, description), { timeout: 20_000 })
      .toHaveLength(1);
    const [record] = await expensesNamed(page, description);
    await expect
      .poll(
        async () => {
          const links = await (await page.request.get(`${api}/api/budget/tags/links`)).json();
          return (links.expenses ?? []).some(
            (l: { record_id: string; tag_id: string }) => l.record_id === record.id && l.tag_id === tagId,
          );
        },
        { timeout: 20_000 },
      )
      .toBe(true);
  } finally {
    await goOnline(context);
    await cleanUp(page, description);
    if (tagId) await page.request.delete(`${api}/api/budget/tags/${tagId}`);
  }
  dropOfflineNoise(consoleErrors);
});

// coregateway#105: a refused record opens in its sheet, and saving the fix
// sends it again under the same id.
test("a couldn't send expense can be edited and sent again", async ({ page, context, consoleErrors }) => {
  const description = unique("refused lunch");
  const fixed = unique("fixed lunch");
  try {
    await goOffline(context, page);
    await addExpense(page, description, 275);
    expect(await expensesNamed(page, description)).toHaveLength(0);

    // The refusal is in place before the connection comes back: the queue
    // sends the moment it does.
    await page.route("**/api/budget/expenses", (route) =>
      route.request().method() === "POST"
        ? route.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ error: "amount too large" }) })
        : route.fallback(),
    );
    await goOnline(context);
    await expect(waitingCount(page)).toHaveText(/1 couldn't send/, { timeout: 20_000 });

    await row(page, description).click();
    const details = page.getByRole("dialog", { name: description });
    await expect(details.getByRole("alert")).toContainText("Couldn't send: amount too large");
    await details.getByRole("button", { name: "Edit" }).click();

    const sheet = page.getByRole("dialog", { name: "Edit expense" });
    await expect(sheet.getByLabel("What was it?")).toHaveValue(description);
    await sheet.getByLabel("What was it?").fill(fixed);
    await sheet.getByLabel("Amount").fill("45");
    await page.unroute("**/api/budget/expenses");
    await sheet.getByRole("button", { name: "Save changes" }).click();
    await expect(sheet).toBeHidden();

    await expect(waitingCount(page)).toHaveCount(0, { timeout: 20_000 });
    await expect(row(page, fixed)).toBeVisible();
    expect(await expensesNamed(page, fixed)).toHaveLength(1);
    expect(await expensesNamed(page, description)).toHaveLength(0);
  } finally {
    await goOnline(context);
    await cleanUp(page, fixed);
    await cleanUp(page, description);
  }
  dropOfflineNoise(consoleErrors);
});

test("a foreign-currency expense counts at the device's rate until corefinance sets it", async ({
  page,
  context,
  consoleErrors,
}) => {
  // The rates last saved on this device: ₱50 to the dollar. The rates
  // provider stays out of reach, so nothing replaces them.
  // A read already on its way when the route went in could still land:
  // the page starts again first, then gets its rates.
  await page.route("https://api.frankfurter.dev/**", (route) => route.abort());
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Expenses" })).toBeVisible();
  await page.evaluate((date) => {
    localStorage.setItem(
      "core-exchange-rates",
      JSON.stringify({ fetchedAt: Date.now(), series: { base: "PHP", rates: { [date]: { USD: 0.02 } } } }),
    );
  }, today());
  const description = unique("offline dollars");
  try {
    await goOffline(context, page);
    await addExpense(page, description, 10, "USD");
    await row(page, description).click();
    const details = page.getByRole("dialog", { name: description });
    await expect(details.getByTestId("estimate")).toHaveText("≈ ₱500.00 · rate set when sent");
    await page.keyboard.press("Escape");

    await goOnline(context);
    await page.reload();
    await expect(waitingCount(page)).toHaveCount(0, { timeout: 20_000 });
    await row(page, description).click();
    // corefinance's rate for the record's date (the e2e fake: 61.573).
    await expect(details.getByTestId("conversion")).toContainText("$10.00 · ₱615.73 at 61.573");
    await expect(details.getByTestId("estimate")).toHaveCount(0);
  } finally {
    await goOnline(context);
    await cleanUp(page, description);
  }
  dropOfflineNoise(consoleErrors);
});

test("no exchange rate yet (502) retries instead of refusing", async ({ page, consoleErrors }) => {
  let refused = 0;
  await page.route("**/api/budget/expenses", (route) => {
    if (route.request().method() === "POST" && refused < 1) {
      refused++;
      return route.fulfill({
        status: 502,
        contentType: "application/json",
        body: JSON.stringify({ error: "no exchange rate for this date yet" }),
      });
    }
    return route.fallback();
  });
  const description = unique("rate later");
  try {
    await addExpense(page, description, 42);
    await expect(row(page, description)).toBeVisible();
    await expect(waitingCount(page)).toHaveCount(0, { timeout: 20_000 });
    expect(refused).toBe(1);
    await expect(page.getByText("couldn't send", { exact: false })).toHaveCount(0);
    expect(await expensesNamed(page, description)).toHaveLength(1);
  } finally {
    await cleanUp(page, description);
  }
  dropOfflineNoise(consoleErrors);
});

test("Retry now sends a waiting item without waiting out its backoff", async ({ page, consoleErrors }) => {
  let failing = true;
  let attempts = 0;
  await page.route("**/api/budget/expenses", (route) => {
    if (route.request().method() === "POST" && failing) {
      attempts++;
      return route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "down" }) });
    }
    return route.fallback();
  });
  const description = unique("retry now");
  try {
    await addExpense(page, description, 42);
    // Three failures put the next automatic try about 8s away.
    await expect.poll(() => attempts, { timeout: 20_000 }).toBeGreaterThanOrEqual(3);
    failing = false;
    await waitingCount(page).click();
    const dialog = page.getByRole("dialog", { name: "Waiting to send" });
    await expect(dialog.getByText(/Tried \d+ times; trying again soon\./)).toBeVisible();
    await dialog.getByRole("button", { name: "Retry now" }).click();
    // Sent at once, well before the next automatic try.
    await expect.poll(async () => (await expensesNamed(page, description)).length, { timeout: 2_500 }).toBe(1);
    await expect(dialog.getByText(description)).toHaveCount(0);
  } finally {
    await cleanUp(page, description);
  }
  dropOfflineNoise(consoleErrors);
});
