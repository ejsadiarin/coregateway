import { expect, login, test, type Page } from "./fixtures";

// The phone's navigation orb floats above the page, but not above a sheet:
// while a record sheet (or any dialog) is open the orb steps aside, so it
// never covers the form, and comes back when the sheet closes.

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

// By its label, not its role: an open dialog hides the rest of the page
// from the accessibility tree, the orb included, whether it shows or not.
const orb = (page: Page) => page.locator('[aria-label="Open navigation"]');

async function closesAndComesBack(page: Page, name: string) {
  const sheet = page.getByRole("dialog", { name });
  await expect(sheet).toBeVisible();
  await expect(orb(page)).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect(orb(page)).toBeVisible();
}

test("the orb hides while a record sheet is open, on the Feed and the Expenses page", async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("core.mobileNav", "orb"));
  await login(page);

  await page.goto("/dashboard/feed");
  await expect(orb(page)).toBeVisible();
  await page
    .locator("form", { has: page.getByRole("textbox", { name: "New note" }) })
    .getByRole("button", { name: "Budget", exact: true })
    .click();
  await closesAndComesBack(page, "New expense");

  await page.goto("/dashboard/budget/expenses");
  await expect(orb(page)).toBeVisible();
  await page.getByRole("button", { name: "Expense", exact: true }).click();
  await closesAndComesBack(page, "New expense");
});
