import { API_URL as api, expect, login, test, type Page } from "./fixtures";

// The Expenses page (coregateway#263): search, filters and sort over the
// timeline, and the Recurring view.

const stamp = Date.now().toString(36);
const day = (back: number) => {
  const d = new Date();
  d.setDate(d.getDate() - back);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const made: string[] = [];
const post = async (page: Page, path: string, data: object) => {
  const res = await page.request.post(`${api}/api/budget/${path}`, { data });
  expect(res.ok(), await res.text()).toBe(true);
  const { id } = await res.json();
  made.push(`${path}/${id}`);
  return id as string;
};
const names = { coffee: `Coffee ${stamp}`, ramen: `Ramen ${stamp}`, laptop: `Laptop ${stamp}`, music: `Music ${stamp}` };
const row = (page: Page, name: string) => page.getByRole("main").getByRole("button", { name: new RegExp(name) });

test.beforeEach(async ({ page }) => {
  await login(page);
  const expense = (description: string, amount: number, over = {}) =>
    post(page, "expenses", { description, amount, currency: "PHP", expense_date: day(0), priority: "want", status: "posted", ...over });
  await expense(names.coffee, 150);
  const ramen = await expense(names.ramen, 1300, { currency: "JPY", expense_date: day(1) });
  await expense(names.laptop, 45000, { expense_date: day(2) });
  const tag = await post(page, "tags", { name: `japan${stamp}` });
  expect((await page.request.post(`${api}/api/budget/expenses/${ramen}/tags`, { data: { tag_id: tag } })).ok()).toBe(true);
  // Due in ten days, so it makes no entry yet.
  await post(page, "recurring-expenses", { description: names.music, amount: 10, currency: "USD", recurring_type: "monthly", start_date: day(-10), priority: "want" });
});

test.afterEach(async ({ page }) => {
  for (const path of made.splice(0)) await page.request.delete(`${api}/api/budget/${path}`);
});

test("search, filters and sort narrow the timeline", async ({ page }) => {
  await page.goto("/dashboard/budget/expenses");
  await expect(row(page, names.ramen)).toContainText("−¥1,300₱518.49");

  // "/" goes to the search, which reads tags as well as names.
  await page.keyboard.press("/");
  const search = page.getByRole("searchbox", { name: "Search expenses" });
  await expect(search).toBeFocused();
  await search.fill(`#japan${stamp}`);
  await expect(row(page, names.ramen)).toBeVisible();
  await expect(row(page, names.coffee)).toHaveCount(0);
  await expect(page.getByRole("status").filter({ hasText: "1 expense" })).toHaveText("1 expense · −₱518.49");
  await search.fill(stamp);

  // A price range compares pesos: ¥1,300 is ₱518.49.
  await page.getByRole("button", { name: "Filter", exact: true }).click();
  const sheet = page.getByRole("dialog", { name: "Filters" });
  await sheet.getByLabel("Lowest price").fill("500");
  await sheet.getByLabel("Highest price").fill("1,000");
  await sheet.getByRole("button", { name: "Show 1 expense" }).click();
  await expect(sheet).toBeHidden();
  await expect(row(page, names.ramen)).toBeVisible();
  await expect(row(page, names.laptop)).toHaveCount(0);

  await page.getByRole("button", { name: "Remove filter: ₱500 – ₱1,000" }).click();
  await expect(row(page, names.laptop)).toBeVisible();

  await page.getByRole("button", { name: "Sort: Newest" }).click();
  await page.getByRole("menuitemradio", { name: "Highest price" }).click();
  await expect(page.getByRole("list", { name: "Highest price" }).getByRole("listitem")).toContainText([names.laptop, names.ramen, names.coffee]);

  // Only made by hand: a filter for recurring finds nothing.
  await page.getByRole("button", { name: "Filter", exact: true }).click();
  await sheet.getByRole("radio", { name: "Recurring" }).click();
  await sheet.getByRole("button", { name: "Show 0 expenses" }).click();
  await page.getByRole("button", { name: "Clear search and filters" }).click();
  await expect(search).toHaveValue("");
  await expect(row(page, names.coffee)).toBeVisible();
});

test("Recurring lists subscriptions with pesos at the live rate", async ({ page }) => {
  await page.goto("/dashboard/budget/expenses");
  await page.getByRole("radio", { name: "Recurring" }).click();
  await expect(page).toHaveURL(/view=recurring/);
  await page.getByRole("searchbox", { name: "Search recurring expenses" }).fill(names.music);
  await expect(row(page, names.music)).toContainText("$10≈ ₱615.73");
  await row(page, names.music).click();
  await expect(page.getByRole("dialog", { name: `Rule: ${names.music}` })).toBeVisible();
});

test("a new expense in another currency says what it is in pesos", async ({ page }) => {
  await page.goto("/dashboard/budget/expenses");
  await page.getByRole("button", { name: "Expense", exact: true }).click();
  const sheet = page.getByRole("dialog", { name: "New expense" });
  await sheet.getByLabel("Amount").fill("20");
  await sheet.getByLabel("Currency").selectOption("USD");
  await expect(sheet.getByText("≈ ₱1,231.46")).toBeVisible();
});

test("a deleted expense can be undone, and nothing is sent until then", async ({ page }) => {
  let sent = 0;
  page.on("request", (r) => {
    if (r.method() === "DELETE" && r.url().includes("/api/budget/expenses/")) sent++;
  });
  await page.goto("/dashboard/budget/expenses");
  const remove = async () => {
    await row(page, names.ramen).click();
    await page.getByRole("dialog", { name: names.ramen }).getByRole("button", { name: "Delete" }).click();
    await expect(row(page, names.ramen)).toHaveCount(0);
  };
  await remove();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(row(page, names.ramen)).toContainText("₱518.49");
  expect(sent).toBe(0);

  await remove();
  await expect.poll(() => sent, { timeout: 10_000 }).toBe(1);
  await page.reload();
  await expect(row(page, names.coffee)).toBeVisible();
  await expect(row(page, names.ramen)).toHaveCount(0);
});

test("Exchange shows live rates and refreshes them", async ({ page }) => {
  await page.goto("/dashboard/exchange");
  await expect(page.getByText(/^Live rates · /)).toBeVisible();
  const refreshed = page.waitForResponse((r) => r.url().endsWith("/api/budget/rates/refresh"));
  await page.getByRole("button", { name: "Refresh rates" }).click();
  expect((await refreshed).status()).toBe(200);
  await expect(page.getByText("Rates updated")).toBeVisible();
});
