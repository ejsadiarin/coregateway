import { expect, login, test } from "./fixtures";

// The phone's nav: the docked bar holds the main services as tabs, with
// every other page under More; the opened orb has the same tabs as a row.

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

test("the bar's tabs are the main services, and More holds the rest", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("core.mobileNav", "bar"));
  await login(page);

  const bar = page.getByRole("navigation").filter({ has: page.getByRole("button", { name: "More" }) });
  for (const name of ["Home", "Feed", "Draw", "Budget", "Kanban"]) {
    await expect(bar.getByRole("button", { name, exact: true })).toBeVisible();
  }

  // A page under a tab lights that tab: Expenses is under Budget.
  await page.goto("/dashboard/budget/expenses");
  await expect(bar.getByRole("button", { name: "Budget" })).toHaveAttribute("aria-current", "page");

  await bar.getByRole("button", { name: "More" }).click();
  const more = page.getByRole("dialog", { name: "More pages" });
  await expect(more.getByRole("button", { name: "Expenses" })).toHaveAttribute("aria-current", "page");
  for (const name of ["Reminders", "Incomes", "Exchange", "Settings"]) {
    await expect(more.getByRole("button", { name, exact: true })).toBeVisible();
  }

  // A page under no tab lights More.
  await more.getByRole("button", { name: "Services" }).click();
  await page.waitForURL("**/dashboard/services");
  await expect(more).toBeHidden();
  await expect(bar.getByRole("button", { name: "More" })).toHaveAttribute("aria-current", "page");

  await bar.getByRole("button", { name: "More" }).click();
  await page.keyboard.press("Escape");
  await expect(more).toBeHidden();
});

test("the opened orb has a row of the main services", async ({ page }) => {
  await login(page);
  await page.goto("/dashboard/kanban");
  await page.locator('[aria-label="Open navigation"]').click();

  const row = page.getByRole("navigation", { name: "Main pages" });
  await expect(row.getByRole("button", { name: "Kanban" })).toHaveAttribute("aria-current", "page");
  await row.getByRole("button", { name: "Feed" }).click();
  await page.waitForURL("**/dashboard/feed");
  await expect(row).toBeHidden();
});
