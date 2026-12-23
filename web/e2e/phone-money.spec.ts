import type { Page } from "@playwright/test";
import { API_URL as api, expect, login, test } from "./fixtures";

// Money on a phone (coregateway#241): one figure, bars to move by, the
// period's entries, and the rest folded away.

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

const ymd = (n = 0) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const whole = (n: number) => new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP", maximumFractionDigits: 0 }).format(n);
const unique = (s: string) => `${s} ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
const list = (page: Page) => page.getByRole("region", { name: "Entries" });

async function add(page: Page, path: "expenses" | "incomes", description: string, amount: number, date = ymd()) {
  const res = await page.request.post(`${api}/api/budget/${path}`, {
    data: { amount, currency: "PHP", description, priority: "want", status: "posted", ...(path === "expenses" ? { expense_date: date, is_debt: false } : { date }) },
  });
  expect(res.ok()).toBe(true);
  return `${path}/${((await res.json()) as { id: string }).id}`;
}
const remove = async (page: Page, made: string[]) => {
  for (const m of made) await page.request.delete(`${api}/api/budget/${m}`);
};

test("one figure, its entries, and bars that move by day", async ({ page }) => {
  await login(page);
  const [lunch, pay, before] = [unique("Lunch"), unique("Pay"), unique("Groceries")];
  const made = [await add(page, "expenses", lunch, 250), await add(page, "incomes", pay, 1000), await add(page, "expenses", before, 400, ymd(1))];
  try {
    const budget = (await (await page.request.get(`${api}/api/budget/period-budget?period=day&date=${ymd()}`)).json()) as { left: number; spent: number; funded: number };
    await page.goto(`/dashboard`);
    await page.goto(`/dashboard/budget?period=day&date=${ymd()}`);
    const left = page.getByTestId("money-left");
    const amount = Number(budget.left) < 0 ? Math.ceil(-Number(budget.left)) : Math.floor(Number(budget.left));
    await expect(left).toContainText(whole(amount));
    await expect(left).toContainText(`today, ${whole(Math.floor(Number(budget.spent)))} of ${whole(Math.floor(Number(budget.funded)))} spent`);
    await expect(list(page)).toContainText(lunch);
    await expect(list(page)).toContainText(pay);
    await expect(list(page)).not.toContainText(before);

    const bars = page.getByRole("group", { name: "Spending over time" }).getByRole("button");
    await expect(bars).toHaveCount(7);
    await expect(bars.nth(6)).toHaveAttribute("aria-pressed", "true");
    await bars.nth(5).tap();
    await expect(page).toHaveURL(new RegExp(`date=${ymd(1)}`));
    await expect(left).toContainText("yesterday");
    await expect(list(page)).toContainText(before);
    await expect(list(page)).not.toContainText(lunch);
    // Past the seven shown, the arrows bring the seven before.
    for (let i = 0; i < 6; i++) await page.getByRole("button", { name: "Previous period" }).tap();
    await expect(page).toHaveURL(new RegExp(`date=${ymd(7)}`));
    await expect(bars.nth(6)).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: "Today", exact: true }).tap();
    await expect(list(page)).toContainText(lunch);

    // None of that is a step for Back.
    await page.goBack();
    await expect(page).toHaveURL(/\/dashboard$/);
  } finally {
    await remove(page, made);
  }
});

test("an expense with no category takes one in place, then opens its sheet, which Back closes", async ({ page }) => {
  await login(page);
  const name = unique("Mystery");
  const made = [await add(page, "expenses", name, 90)];
  try {
    await page.goto(`/dashboard/budget?period=week&date=${ymd()}`);
    const row = list(page).getByRole("button").filter({ hasText: name });
    await expect(row).toContainText("What was it for?");
    await row.tap();
    const choices = page.getByRole("group", { name: `Category for ${name}` }).getByRole("button");
    const picked = (await choices.first().textContent())!;
    await choices.first().tap();
    await expect(choices).toHaveCount(0);
    await expect(row).toContainText(picked);
    await expect
      .poll(async () => ((await (await page.request.get(`${api}/api/budget/${made[0]}`)).json()) as { category_id?: string }).category_id ?? "")
      .not.toBe("");

    await row.tap();
    const sheet = page.getByRole("dialog", { name });
    await expect(sheet).toBeVisible();
    await page.waitForTimeout(600);
    await page.goBack();
    await expect(sheet).toBeHidden();
    await expect(page).toHaveURL(/budget\?period=week/);

    // Edit goes on to the entry's form, and saves.
    await row.tap();
    await page.waitForTimeout(600);
    await sheet.getByRole("button", { name: "Edit" }).tap();
    const form = page.getByRole("dialog", { name: "Edit expense" });
    await expect(form).toBeVisible();
    await page.waitForTimeout(700);
    await expect(form).toBeVisible();
    await form.getByLabel("Amount").fill("95");
    await form.getByRole("button", { name: /^Save/ }).tap();
    await expect(form).toBeHidden();
    await expect(row).toContainText("95");
  } finally {
    await remove(page, made);
  }
});

test("the rest of the figures fold away, and stay as they were left", async ({ page }) => {
  await login(page);
  await page.goto("/dashboard/budget");
  const rest = page.getByRole("button", { name: "The rest of the figures" });
  await expect(rest).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByTestId("where-it-went-card")).toHaveCount(0);
  await rest.tap();
  for (const id of ["where-it-went-card", "coming-up-card", "spending-calendar-card"]) await expect(page.getByTestId(id)).toBeVisible();
  await expect(page.getByText("On hand", { exact: true })).toBeVisible();
  await page.reload();
  await expect(rest).toHaveAttribute("aria-expanded", "true");
  await page.getByTestId("spending-calendar-card").getByRole("button", { name: / spen/ }).first().tap();
  await expect(page).toHaveURL(/period=day/);
});

test("large amounts fit any phone, and a budget that can't be read says so", async ({ page }) => {
  await login(page);
  await page.route("**/api/budget/period-budget*", (route) =>
    route.fulfill({ json: { period: "week", start_date: ymd(), end_date: ymd(), funded: 1234567.89, projected_income: 1000, spent: 2234567.89, bills_still_due: 0, left: -1000000.4, safe_to_spend_per_day: 0, previous_spent_to_point: 1, previous_spent_total: 1 } }),
  );
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/dashboard/budget");
    await expect(page.getByTestId("money-left")).toContainText("₱1,000,001");
    await expect(page.getByTestId("money-left")).toContainText("over this week");
    const over = await page.evaluate(() => [document.documentElement, document.querySelector("main")!].map((e) => e.scrollWidth - e.clientWidth));
    expect(over, `overflow at ${width}px`).toEqual([0, 0]);
  }
  await page.route("**/api/budget/period-budget*", (route) => route.fulfill({ status: 500, body: "{}" }));
  await page.reload();
  await expect(page.getByText("Couldn't load your money.")).toBeVisible();
});
