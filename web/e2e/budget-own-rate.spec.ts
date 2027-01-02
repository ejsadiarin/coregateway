import { API_URL as api, expect, login, test, type Page } from "./fixtures";

// The owner's own pesos or rate on a record in another currency
// (coregateway#304): what a money changer gave, or what a card charged.

const name = `Dollars ${Date.now().toString(36)}`;
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const row = (page: Page) => page.getByRole("main").getByRole("button", { name: new RegExp(name) });
const saved = async (page: Page, kind: "incomes" | "expenses") => {
  const list = await (await page.request.get(`${api}/api/budget/${kind}?page_size=100`)).json();
  const all = (Array.isArray(list) ? list : (list.data ?? list[kind])) as { id: string; description: string; amount_php: string; exchange_rate: string; own_rate: boolean }[];
  const r = all.find((x) => x.description === name);
  return r && { id: r.id, pesos: Number(r.amount_php), rate: Number(r.exchange_rate), own: r.own_rate };
};

test.beforeEach(async ({ page }) => login(page));
test.afterEach(async ({ page }) => {
  for (const kind of ["incomes", "expenses"] as const) {
    const r = await saved(page, kind);
    if (r) await page.request.delete(`${api}/api/budget/${kind}/${r.id}`);
  }
});

const openEdit = async (page: Page) => {
  await row(page).click();
  await page.getByRole("dialog", { name }).getByRole("button", { name: "Edit", exact: true }).click();
  return page.getByRole("dialog", { name: /^Edit/ });
};

test("an income takes the pesos a money changer gave, and gives them back", async ({ page }) => {
  const made = await page.request.post(`${api}/api/budget/incomes`, {
    data: { description: name, amount: 100, currency: "USD", date: today(), priority: "want", status: "posted" },
  });
  expect(made.ok(), await made.text()).toBe(true);
  await page.goto("/dashboard/budget/incomes");
  let sheet = await openEdit(page);
  await sheet.getByLabel("Actual pesos").last().fill("5,980");
  await expect(sheet.getByLabel("Pesos per USD")).toHaveValue("59.8");
  await sheet.getByRole("button", { name: "Save changes" }).click();
  await expect(sheet).toBeHidden();
  await expect(row(page)).toContainText("₱5,980");
  await expect.poll(() => saved(page, "incomes")).toMatchObject({ pesos: 5980, rate: 59.8, own: true });

  await page.reload();
  await row(page).click();
  await expect(page.getByTestId("conversion")).toContainText("₱5,980.00 at 59.8 (your rate)");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // A new amount keeps the rate.
  sheet = await openEdit(page);
  await sheet.getByLabel("Amount", { exact: true }).fill("50");
  await expect(sheet.getByLabel("Actual pesos").last()).toHaveValue("2990.00");
  await sheet.getByRole("button", { name: "Use CORE's rate" }).click();
  await expect(sheet.getByText(/^≈ ₱/)).toBeVisible();
  await sheet.getByRole("button", { name: "Save changes" }).click();
  await expect(sheet).toBeHidden();
  await expect.poll(async () => (await saved(page, "incomes"))?.own).toBe(false);
});

test("a new dollar expense saved offline at the owner's rate keeps it", async ({ page, context }) => {
  await page.goto("/dashboard/budget/expenses");
  await page.getByRole("button", { name: "Expense", exact: true }).click();
  const sheet = page.getByRole("dialog", { name: "New expense" });
  await sheet.getByLabel("Amount", { exact: true }).fill("20");
  await expect(sheet.getByLabel("Pesos per USD")).toHaveCount(0); // pesos need none
  await sheet.getByLabel("Currency").selectOption("USD");
  await sheet.getByLabel("What was it?").fill(name);
  await sheet.getByLabel("Pesos per USD").fill("63.25");
  await expect(sheet.getByLabel("Actual pesos").last()).toHaveValue("1265.00");
  await context.setOffline(true);
  await sheet.getByRole("button", { name: /^Add expense/ }).click();
  await expect(sheet).toBeHidden({ timeout: 15_000 });
  await expect(row(page)).toContainText("₱1,265");
  await context.setOffline(false);
  await expect.poll(() => saved(page, "expenses"), { timeout: 20_000 }).toMatchObject({ pesos: 1265, rate: 63.25, own: true });
});
