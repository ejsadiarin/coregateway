import { API_URL as api, expect, login, test } from "./fixtures";

const ymd = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
const today = () => ymd(new Date());
const daysAgo = (days: number) => {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return ymd(date);
};

const peso = (value: number) =>
  new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency: "PHP",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);

const periodCard = (page: import("@playwright/test").Page) =>
  page.getByTestId("period-budget-card");

const outlookOf = async (page: import("@playwright/test").Page) => {
  const res = await page.request.get(`${api}/api/budget/outlook?week_start=sunday`);
  expect(res.ok()).toBe(true);
  return (await res.json()) as { money: { lasts_days: number | null }; today: { left: number; budget: number } };
};

test.beforeEach(async ({ page }) => {
  await login(page);
});

test("headline shows money on hand, committed and how long it lasts", async ({ page }) => {
  const res = await page.request.get(`${api}/api/budget/current-total-money`);
  expect(res.ok()).toBe(true);
  const money = (await res.json()) as {
    total_money: number;
    committed: number;
  };
  // The Plan tab's figure, not all the money over 30 days (coregateway#282).
  const lasts = (await outlookOf(page)).money.lasts_days;

  await page.goto(`/dashboard/budget?period=day&date=${today()}`);
  const card = page.getByTestId("money-on-hand-card");
  await expect(card).toContainText(peso(Number(money.total_money)));
  await expect(card).toContainText(peso(Number(money.committed)));
  await expect(card).toContainText(lasts === null ? "Not enough spending to go by yet." : `${lasts} day`);
});

test("period budget matches the read and the selector survives a reload", async ({ page }) => {
  const date = today();
  const incomeDescription = `e2e unified income ${Date.now()}`;
  const expenseDescription = `e2e unified expense ${Date.now()}`;
  const created: string[] = [];
  try {
    const income = await page.request.post(`${api}/api/budget/incomes`, {
      data: {
        amount: 1234,
        currency: "PHP",
        description: incomeDescription,
        date,
        priority: "need",
        status: "posted",
      },
    });
    expect(income.ok()).toBe(true);
    const incomeRow = (await income.json()) as { id: string };
    created.push(`incomes/${incomeRow.id}`);

    const expense = await page.request.post(`${api}/api/budget/expenses`, {
      data: {
        amount: 234,
        currency: "PHP",
        description: expenseDescription,
        expense_date: date,
        priority: "want",
        status: "posted",
        is_debt: false,
      },
    });
    expect(expense.ok()).toBe(true);
    const expenseRow = (await expense.json()) as { id: string };
    created.push(`expenses/${expenseRow.id}`);

    const budgetRes = await page.request.get(
      `${api}/api/budget/period-budget?period=day&date=${date}`,
    );
    expect(budgetRes.ok()).toBe(true);
    const budget = (await budgetRes.json()) as { funded: number; spent: number };
    const { left } = (await outlookOf(page)).today;

    // Home and the page it opens say the same about today (coregateway#282).
    await page.goto("/dashboard");
    await expect(page.getByTestId("budget-line")).toContainText(peso(Math.abs(left)));

    await page.goto(`/dashboard/budget?period=day&date=${date}`);
    const card = periodCard(page);
    await expect(card).toContainText(peso(Number(budget.funded)));
    await expect(card).toContainText(peso(Number(budget.spent)));
    await expect(card).toContainText(left < 0 ? "Over today" : "Left today");
    await expect(card).toContainText(peso(Math.abs(left)));
    await expect(card).toContainText("by this time yesterday");
    await expect(page.getByText(incomeDescription, { exact: true })).toBeVisible();
    await expect(page.getByText(expenseDescription, { exact: true })).toBeVisible();

    // Stepping back and forward moves the budget and the recent lists
    // together.
    await page.getByRole("button", { name: "Previous period" }).click();
    await expect(page).toHaveURL(new RegExp(`date=${daysAgo(1)}`));
    await expect(page.getByText(expenseDescription, { exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: "Next period" }).click();
    await expect(page.getByText(expenseDescription, { exact: true })).toBeVisible();

    await page.getByRole("button", { name: "Week", exact: true }).click();
    await expect(page).toHaveURL(/period=week/);
    await expect(card).toContainText("by the same point last week");
    await expect(page.getByText(expenseDescription, { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Week", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    await page.getByRole("button", { name: "Month", exact: true }).click();
    await expect(page).toHaveURL(/period=month/);
    await expect(page.getByText(expenseDescription, { exact: true })).toBeVisible();

    await page.reload();
    await expect(page.getByRole("button", { name: "Month", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(page.getByRole("button", { name: "Day", exact: true })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  } finally {
    for (const row of created) {
      const res = await page.request.delete(`${api}/api/budget/${row}`);
      expect(res.ok() || res.status() === 404).toBe(true);
    }
  }
});

test("adding an expense refreshes the headline and period budget", async ({ page }) => {
  const date = today();
  const description = `e2e live expense ${Date.now()}`;
  const amount = 321;

  const budgetRes = await page.request.get(
    `${api}/api/budget/period-budget?period=day&date=${date}`,
  );
  expect(budgetRes.ok()).toBe(true);
  const budget = (await budgetRes.json()) as { spent: number };
  const moneyRes = await page.request.get(`${api}/api/budget/current-total-money`);
  expect(moneyRes.ok()).toBe(true);
  const money = (await moneyRes.json()) as { total_money: number };

  let createdId: string | undefined;
  try {
    await page.goto(`/dashboard/budget?period=day&date=${date}`);
    await page.getByRole("button", { name: "Add Expense" }).click();
    const dialog = page.getByRole("dialog", { name: "New expense" });
    await dialog.getByLabel("Amount").fill(String(amount));
    await dialog.getByLabel("What was it?").fill(description);
    const created = page.waitForResponse(
      (r) => r.url().endsWith("/api/budget/expenses") && r.request().method() === "POST",
    );
    await dialog.getByRole("button", { name: "Add expense" }).click();
    createdId = ((await (await created).json()) as { id: string }).id;
    await expect(dialog).toBeHidden();

    await expect(periodCard(page)).toContainText(peso(Number(budget.spent) + amount));
    const moneyCard = page.getByTestId("money-on-hand-card");
    await expect(moneyCard).toContainText(peso(Number(money.total_money) - amount));
  } finally {
    if (createdId) {
      const res = await page.request.delete(`${api}/api/budget/expenses/${createdId}`);
      expect(res.ok() || res.status() === 404).toBe(true);
    }
  }
});

test("a past period has no safe-to-spend estimate", async ({ page }) => {
  await page.goto(`/dashboard/budget?period=day&date=${daysAgo(1)}`);
  const card = periodCard(page);
  await expect(card).toContainText("n/a");
  await expect(card).toContainText("past period");
});

test("the headline works at the narrowest width with cards", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.goto(`/dashboard/budget?period=day&date=${today()}`);
  await expect(page.getByText("Money on hand", { exact: true })).toBeVisible();
  await expect(periodCard(page)).toContainText("Money in");
  await expect(page.getByRole("button", { name: "Month", exact: true })).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test("retired budget pages and nav items are gone", async ({ page }) => {
  await page.goto(`/dashboard/budget?period=day&date=${today()}`);
  await expect(page.getByText("Budget 2", { exact: true })).toHaveCount(0);
  await expect(page.getByText("Budget 3", { exact: true })).toHaveCount(0);
  await expect(page.getByText("Budget 4", { exact: true })).toHaveCount(0);

  await page.goto("/dashboard/budget2");
  await expect(page).not.toHaveURL(/budget2/);
});

test("guest mode reads the budget without write actions", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("button", { name: "Try Demo Mode (Guest Access)" }).click();
  await page.waitForURL("**/dashboard");
  await page.goto(`/dashboard/budget?period=day&date=${today()}`);
  await expect(page.getByText("Money on hand", { exact: true })).toBeVisible();
  await expect(periodCard(page)).toContainText("Money in");
  await expect(page.getByRole("button", { name: "Add Expense" })).toBeDisabled();
});
