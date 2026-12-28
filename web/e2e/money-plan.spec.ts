import type { Page } from "@playwright/test";
import { API_URL as api, expect, login, test } from "./fixtures";

// Money that looks ahead (coregateway#242): nudges, the plan, trips and who
// owes what. The arithmetic is tested in corefinance.

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

const ymd = (ago = 0) => {
  const d = new Date();
  d.setDate(d.getDate() - ago);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const unique = (s: string) => `${s} ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
const nudges = (page: Page) => page.getByRole("region", { name: "Money nudges" });
const part = (page: Page, name: string) => page.getByRole("region", { name, exact: true });

async function post(page: Page, path: string, data: object): Promise<string> {
  const res = await page.request.post(`${api}/api/budget/${path}`, { data });
  expect(res.ok(), await res.text()).toBe(true);
  return ((await res.json()) as { id: string }).id;
}
const spend = (page: Page, description: string, amount: number, ago = 0, more: object = {}) =>
  post(page, "expenses", { amount, currency: "PHP", description, priority: "want", status: "posted", expense_date: ymd(ago), is_debt: false, ...more });
const outlook = async (page: Page) =>
  (await (await page.request.get(`${api}/api/budget/outlook`)).json()) as { plan: { savings: number; investments: number; split: { fun: number } }; nudges: { key: string }[] };

// A clean slate: nothing nudging, no plan.
test.beforeEach(async ({ page }) => {
  await login(page);
  await page.request.put(`${api}/api/budget/plan`, { data: { savings: 0, investments: 0 } });
  for (const n of (await outlook(page)).nudges) await page.request.post(`${api}/api/budget/nudges/dismiss`, { data: { key: n.key } });
});

test("a trip over its budget says so on Home and in the messages, and is dismissed for good", async ({ page }) => {
  await page.unroute("**/api/coreban/messages/money");
  const name = unique("Elyu");
  const [lunch, tickets] = [unique("Lunch"), unique("Tickets")];
  // Money enough that being short of it is not the first thing to say.
  const income = await post(page, "incomes", { amount: 100000, currency: "PHP", description: unique("Gift"), date: ymd(), priority: "need", status: "posted" });
  const made = [await spend(page, lunch, 3100), await spend(page, tickets, 1040)];
  try {
    await page.goto("/dashboard/budget?view=plan");
    await part(page, "Trips").getByRole("button", { name: /^New trip/ }).tap();
    const sheet = page.getByRole("dialog", { name: "New trip" });
    await sheet.getByLabel("Where to?").fill(name);
    await sheet.getByLabel("Budget, in pesos").fill("3000");
    await sheet.getByRole("button", { name: "Add trip" }).tap();
    await expect(sheet).toBeHidden();
    const trip = part(page, "Trips").getByRole("button", { name: new RegExp(name) });
    await expect(trip).toContainText("over");

    await page.goto("/dashboard");
    await expect(nudges(page)).toContainText(`${name} is over its budget`);
    await expect
      .poll(async () => ((await (await page.request.get(`${api}/api/coreban/messages`)).json()) as { messages: { title: string }[] }).messages.filter((m) => m.title.startsWith(name)).length)
      .toBe(1);
    await nudges(page).getByRole("link", { name: "See the trip" }).tap();

    // The tickets were not for the trip: out they go, and it is not over.
    await trip.tap();
    const edit = page.getByRole("dialog", { name });
    await edit.getByRole("checkbox", { name: new RegExp(tickets) }).tap();
    await expect(edit.getByRole("checkbox", { name: new RegExp(tickets) })).not.toBeChecked();
    await edit.getByLabel("Budget, in pesos").fill("3500");
    await edit.getByRole("button", { name: "Save" }).tap();
    await expect(edit).toBeHidden();
    await expect(trip).toContainText("left");

    // Over again; dismissed, it stays away.
    await trip.tap();
    await page.waitForTimeout(600);
    await edit.getByRole("checkbox", { name: new RegExp(tickets) }).tap();
    await expect(edit.getByRole("checkbox", { name: new RegExp(tickets) })).toBeChecked();
    await page.goBack(); // Back closes the sheet
    await expect(edit).toBeHidden();
    await page.goto("/dashboard");
    await nudges(page).getByRole("button", { name: `Dismiss: ${name} is over its budget` }).tap();
    await expect(page.getByText(`${name} is over its budget`)).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole("link", { name: /^Money today:/ })).toBeVisible();
    await expect(page.getByText(`${name} is over its budget`)).toHaveCount(0);
  } finally {
    const { trips } = (await outlook(page)) as unknown as { trips: { id: string; name: string }[] };
    for (const t of trips.filter((t) => t.name === name)) await page.request.delete(`${api}/api/budget/trips/${t.id}`);
    for (const id of made) await page.request.delete(`${api}/api/budget/expenses/${id}`);
    await page.request.delete(`${api}/api/budget/incomes/${income}`);
  }
});

test("a salary is shared out into the balances, which the split decides", async ({ page }) => {
  const categories = (await (await page.request.get(`${api}/api/budget/income-categories`)).json()) as { id: string; name: string }[];
  const id = await post(page, "incomes", { amount: 15000, currency: "PHP", description: unique("Pay"), date: ymd(), priority: "need", status: "posted", category_id: categories.find((c) => c.name === "salary")!.id });
  try {
    await page.goto("/dashboard/budget?view=plan");
    const plan = part(page, "Balances");
    await expect(plan).toContainText("Add yours");
    await plan.getByRole("button", { name: /^Savings/ }).tap();
    const sheet = page.getByRole("dialog", { name: "Set balances" });
    await sheet.getByLabel("Savings account").fill("6,781.05");
    await sheet.getByRole("button", { name: "Save" }).tap();
    await expect(sheet).toBeHidden();
    await expect(plan).toContainText("₱6,781");

    // A split of their own, which has to add up.
    await part(page, "Salary split").getByRole("button", { name: "Change the salary split" }).tap();
    const split = page.getByRole("dialog", { name: "How a salary is shared out" });
    for (const [label, pct] of [["Everyday, %", "40"], ["Savings, %", "30"], ["Investing, %", "20"], ["Fun, %", "15"]]) await split.getByLabel(label).fill(pct);
    await expect(split.getByRole("status")).toContainText("Adds up to 105%");
    await expect(split.getByRole("button", { name: "Save" })).toBeDisabled();
    await split.getByLabel("Fun, %").fill("10");
    await split.getByRole("button", { name: "Save" }).tap();
    await expect(split).toBeHidden();

    await page.reload();
    const salary = page.getByRole("group", { name: "Salary to share out" });
    await expect(salary.getByLabel("To savings")).toHaveValue("4500");
    await salary.getByLabel("To investments").fill("2000");
    await salary.getByRole("button", { name: "I moved it" }).tap();
    await expect(salary).toBeHidden();
    await expect.poll(async () => (await outlook(page)).plan).toMatchObject({ savings: 11281.05, investments: 2000, split: { fun: 10 } });
  } finally {
    await page.request.delete(`${api}/api/budget/incomes/${id}`);
  }
});

test("who owes what can be reminded, opened and hidden", async ({ page }) => {
  await page.addInitScript(() => {
    navigator.share = async (d) => void ((window as unknown as { shared: string }).shared = d!.text!);
  });
  const [who, what] = [unique("Zel"), unique("Samgyup")];
  const id = await spend(page, what, 900, 5, { shares: [{ name: who, amount: 450 }] });
  try {
    await page.goto("/dashboard/budget?view=plan");
    const owed = part(page, "Owed to you");
    await owed.getByRole("button", { name: `Remind ${who}` }).tap();
    const text = await page.evaluate(() => (window as unknown as { shared: string }).shared);
    expect(text).toContain(`Hi ${who}!`);
    expect(text).toContain(what);
    await owed.getByRole("button", { name: new RegExp(`^${who}`) }).tap();
    await owed.getByRole("button", { name: new RegExp(what) }).tap();
    const sheet = page.getByRole("dialog", { name: what });
    await expect(sheet).toBeVisible();
    await page.waitForTimeout(600);
    await page.goBack();
    await expect(sheet).toBeHidden();
    await owed.getByRole("button", { name: `Hide ${who}` }).tap();
    await expect(owed.getByText(who)).toHaveCount(0);
    await page.reload();
    await expect(part(page, "Trips")).toBeVisible();
    await expect(page.getByText(who)).toHaveCount(0);
  } finally {
    await page.request.delete(`${api}/api/budget/expenses/${id}`);
  }
});

test("each view's actions are in one row at the top, and do what they say", async ({ page }) => {
  const can = page.getByRole("group", { name: "What you can do" });
  await page.goto("/dashboard/budget?view=plan");
  for (const [action, sheet] of [["Set balances", "Set balances"], ["Add trip", "New trip"], ["Split salary", "How a salary is shared out"]]) {
    await can.getByRole("button", { name: action }).tap();
    await expect(page.getByRole("dialog", { name: sheet })).toBeVisible();
    await page.waitForTimeout(600);
    await page.goBack();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }
  await page.goto("/dashboard/budget");
  for (const [action, sheet] of [["Add expense", "New expense"], ["Add income", "New income"]]) {
    await can.getByRole("button", { name: action }).tap();
    await expect(page.getByRole("dialog", { name: sheet })).toBeVisible();
    await page.waitForTimeout(600);
    await page.goBack();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }
  await can.getByRole("link", { name: "All incomes" }).tap();
  await expect(page).toHaveURL(/budget\/incomes/);
});

test("the plan fits any phone, and a wide screen has it too", async ({ page }) => {
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/dashboard/budget?view=plan");
    await expect(part(page, "This month")).toBeVisible();
    const over = await page.evaluate(() => [document.documentElement, document.querySelector("main")!].map((e) => e.scrollWidth - e.clientWidth));
    expect(over, `overflow at ${width}px`).toEqual([0, 0]);
  }
  await page.getByRole("button", { name: "Spending" }).click();
  await expect(page.getByTestId("period-budget-card")).toBeVisible();
  await expect(page).not.toHaveURL(/view=plan/);
});

test("a demo guest sees the plan and is told it is read-only", async ({ page }) => {
  await page.context().clearCookies();
  await page.goto("/login");
  await page.getByRole("button", { name: "Try Demo Mode (Guest Access)" }).click();
  await page.waitForURL("**/dashboard");
  await page.goto("/dashboard/budget?view=plan");
  await page.getByRole("group", { name: "What you can do" }).getByRole("button", { name: "Set balances" }).tap();
  const sheet = page.getByRole("dialog", { name: "Set balances" });
  await sheet.getByLabel("Savings account").fill("100");
  await sheet.getByRole("button", { name: "Save" }).tap();
  await expect(page.getByText(/read-only/).first()).toBeVisible();
});
