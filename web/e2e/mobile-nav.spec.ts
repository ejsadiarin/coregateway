import { expect, login, test } from "./fixtures";

// The phone's nav: the docked bar holds the main services as tabs, with
// every other page under More. It is the phone's only nav (coregateway#222).

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

test("the bar's tabs are the main services, and More holds the rest", async ({ page }) => {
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

test("tapping the tab you're in shows the pages under it", async ({ page }) => {
  await login(page);
  const bar = page.getByRole("navigation").filter({ has: page.getByRole("button", { name: "More" }) });

  // From another tab, Feed just goes to the Feed.
  await bar.getByRole("button", { name: "Feed", exact: true }).click();
  await page.waitForURL("**/dashboard/feed");
  const tray = page.getByRole("menu", { name: "Feed pages" });
  await expect(tray).toBeHidden();

  // In the Feed, Feed opens its tray: the Feed, then Pages.
  await bar.getByRole("button", { name: "Feed", exact: true }).click();
  await expect(tray.getByRole("menuitem", { name: "Feed" })).toHaveAttribute("aria-current", "page");
  await tray.getByRole("menuitem", { name: "Pages" }).click();
  await page.waitForURL("**/dashboard/feed/pages");
  await expect(tray).toBeHidden();

  // Kanban's tray holds This week and Reminders; Escape closes it.
  await page.goto("/dashboard/kanban");
  await bar.getByRole("button", { name: "Kanban", exact: true }).click();
  const kanban = page.getByRole("menu", { name: "Kanban pages" });
  for (const name of ["Kanban", "This week", "Reminders"]) {
    await expect(kanban.getByRole("menuitem", { name, exact: true })).toBeVisible();
  }
  await page.keyboard.press("Escape");
  await expect(kanban).toBeHidden();

  // A tab with nothing under it opens no tray.
  await bar.getByRole("button", { name: "Draw", exact: true }).click();
  await page.waitForURL("**/dashboard/draw");
  await bar.getByRole("button", { name: "Draw", exact: true }).click();
  await expect(page.getByRole("menu")).toBeHidden();
});

test("the bar stays put: dragging it up lifts nothing off, and an old orb setting is ignored", async ({ page }) => {
  // What the removed orb left behind in a phone's storage.
  await page.addInitScript(() => sessionStorage.setItem("core.mobileNav", "orb"));
  await login(page);
  const bar = page.getByRole("navigation").filter({ has: page.getByRole("button", { name: "More" }) });
  await expect(bar).toBeVisible();
  await expect(page.locator('[aria-label="Open navigation"]')).toHaveCount(0);

  const box = (await bar.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + 10);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y - 120, { steps: 8 });
  await page.mouse.up();
  await expect(bar).toBeVisible();
  expect((await bar.boundingBox())!.y).toBeCloseTo(box.y, 0);
  await expect(page.locator('[aria-label="Open navigation"]')).toHaveCount(0);
});
