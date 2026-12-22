import type { Page } from "@playwright/test";
import { API_URL as api, expect, login, test } from "./fixtures";

// Home on a phone (coregateway#238): tiles, the + in the bar, and what Back
// and a swipe down close.

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

const bar = (page: Page) => page.getByRole("navigation").filter({ has: page.getByRole("button", { name: "More" }) });
const allQuests = (page: Page) => page.getByRole("dialog", { name: "All quests" });
const openQuests = async (page: Page) => {
  await page.getByRole("button", { name: /^Daily quests/ }).tap();
  await expect(allQuests(page).getByRole("button", { name: "Write your own" })).toBeVisible();
  await page.waitForTimeout(600); // opened out in full
};
const onHome = (page: Page) => expect(page).toHaveURL(/\/dashboard$/);

async function swipe(page: Page, from: [number, number], to: [number, number]) {
  const cdp = await page.context().newCDPSession(page);
  const send = (type: "touchStart" | "touchMove" | "touchEnd", x?: number, y?: number) =>
    cdp.send("Input.dispatchTouchEvent", { type, touchPoints: x === undefined ? [] : [{ x, y: y! }] });
  await send("touchStart", ...from);
  for (let i = 1; i <= 10; i++) {
    await send("touchMove", from[0] + ((to[0] - from[0]) * i) / 10, from[1] + ((to[1] - from[1]) * i) / 10);
    await page.waitForTimeout(12);
  }
  await send("touchEnd");
}

test("quests take 70% beside the day's money and what's next, and fit any phone", async ({ page }) => {
  await login(page);
  await page.route("**/api/budget/period-budget*", (route) =>
    route.fulfill({ json: { safe_to_spend_per_day: 123456.78, left: 123456.78, spent: 98765.43 } }),
  );
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/dashboard");
    const quests = page.getByRole("region", { name: "Daily quests" });
    await expect(page.getByTestId("money-tile")).toContainText("₱98,765 spent");
    const [q, m] = [(await quests.boundingBox())!, (await page.getByRole("link", { name: "Money today" }).boundingBox())!];
    expect(q.width / (q.width + m.width)).toBeCloseTo(0.7, 1);
    expect(m.x).toBeGreaterThan(q.x + q.width);
    const overflow = await page.evaluate(() => {
      const figure = document.querySelector('[data-testid="money-tile"]')!;
      return [document.documentElement, document.querySelector("main")!, figure].map((el) => el.scrollWidth - el.clientWidth);
    });
    expect(overflow, `overflow at ${width}px`).toEqual([0, 0, 0]);
  }
});

test("over budget, and a budget that can't be read, say so on the tile", async ({ page }) => {
  await login(page);
  await page.route("**/api/budget/period-budget*", (route) => route.fulfill({ json: { safe_to_spend_per_day: 0, left: -250, spent: 1050 } }));
  await page.goto("/dashboard");
  await expect(page.getByTestId("money-tile")).toContainText("Over");
  await expect(page.getByTestId("money-tile").locator(".text-destructive")).toBeVisible();
  await page.route("**/api/budget/period-budget*", (route) => route.fulfill({ status: 500, body: "{}" }));
  await page.reload();
  await expect(page.getByTestId("money-tile")).toContainText("Couldn't load your money.");
});

test("a tile opens its page, and Back comes home", async ({ page }) => {
  await login(page);
  for (const [tile, url] of [
    ["Money today", /\/dashboard\/budget\?period=day/],
    ["Coming up", /\/dashboard\/kanban\/calendar$/],
    ["Cards due today", /\/dashboard\/kanban/],
    ["Last note", /\/dashboard\/feed$/],
  ] as const) {
    await page.getByRole("link", { name: tile }).tap();
    await expect(page).toHaveURL(url);
    await expect(page.locator("html")).not.toHaveClass(/growing-page/);
    await page.goBack();
    await onHome(page);
  }
});

test("all the quests open out of their tile, and close on a swipe down or Back", async ({ page }) => {
  await login(page);
  await openQuests(page);
  // Down from the middle of the list, not only its top.
  await swipe(page, [200, 420], [205, 660]);
  await expect(allQuests(page)).toBeHidden();

  await openQuests(page);
  await swipe(page, [200, 420], [200, 450]); // a nudge springs back
  await page.waitForTimeout(400);
  await expect(allQuests(page)).toBeVisible();
  await page.goBack();
  await expect(allQuests(page)).toBeHidden();
  await onHome(page);

  // A quest's own sheet over it closes first.
  await openQuests(page);
  await allQuests(page).getByRole("button", { name: "Edit quests" }).tap();
  const manager = page.getByRole("dialog").filter({ hasNot: page.getByRole("button", { name: "Back to Home" }) });
  await expect(manager).toBeVisible();
  await page.waitForTimeout(600);
  await page.goBack();
  await expect(manager).toBeHidden();
  await expect(allQuests(page)).toBeVisible();
  await page.goBack();
  await expect(allQuests(page)).toBeHidden();
  await onHome(page);
});

test("Back closes More and the tray, and any tab goes back to Home", async ({ page }) => {
  await login(page);
  await bar(page).getByRole("button", { name: "More" }).tap();
  const more = page.getByRole("dialog", { name: "More pages" });
  await expect(more).toBeVisible();
  await page.goBack();
  await expect(more).toBeHidden();
  await onHome(page);

  await bar(page).getByRole("button", { name: "Kanban", exact: true }).tap();
  await expect(page).toHaveURL(/kanban/);
  await bar(page).getByRole("button", { name: "Feed", exact: true }).tap();
  await expect(bar(page).getByRole("button", { name: "Feed", exact: true })).toHaveAttribute("aria-current", "page");
  await bar(page).getByRole("button", { name: "Feed", exact: true }).tap();
  const tray = page.getByRole("menu", { name: "Feed pages" });
  await expect(tray).toBeVisible();
  await swipe(page, [200, 300], [200, 480]);
  await expect(tray).toBeHidden();
  await page.goBack();
  await onHome(page);

  // Going on from More leaves no dead step behind.
  await bar(page).getByRole("button", { name: "More" }).tap();
  await more.getByRole("button", { name: "Draw", exact: true }).tap();
  await expect(page).toHaveURL(/draw$/);
  await page.goBack();
  await onHome(page);
  await expect(more).toBeHidden();
});

test("+ writes a note to the Feed, from any page", async ({ page }) => {
  await login(page);
  await bar(page).getByRole("button", { name: "Money", exact: true }).tap();
  await expect(page).toHaveURL(/budget$/);
  const add = page.getByRole("button", { name: "Add", exact: true });
  const box = (await add.boundingBox())!;
  expect(box.x + box.width / 2).toBeCloseTo(195, 0);

  await add.tap();
  const panel = page.getByRole("dialog", { name: "Add" });
  await panel.getByRole("button", { name: /^Note/ }).tap();
  const text = `Quick note ${Date.now().toString(36)}`;
  await panel.getByRole("textbox", { name: "Your note" }).fill(text);
  // Back goes to the choices, then closes; what was typed is kept.
  await page.goBack();
  await expect(panel.getByRole("button", { name: /^Expense/ })).toBeVisible();
  await page.goBack();
  await expect(panel).toBeHidden();
  await expect(page).toHaveURL(/budget$/);
  await add.tap();
  await panel.getByRole("button", { name: /^Note/ }).tap();
  await expect(panel.getByRole("textbox", { name: "Your note" })).toHaveValue(text);
  await panel.getByRole("button", { name: "Add note" }).tap();
  await expect(panel).toBeHidden();

  const saved = async () => {
    const { notes } = (await (await page.request.get(`${api}/api/coreban/notes`)).json()) as { notes: { id: string; text: string }[] };
    return notes.find((n) => n.text === text);
  };
  await expect.poll(async () => (await saved())?.text).toBe(text);
  await page.request.delete(`${api}/api/coreban/notes/${(await saved())!.id}`);
  await page.goBack();
  await onHome(page);
});

test("+ opens the app's own expense and card sheets, and Back closes them", async ({ page }) => {
  await login(page);
  for (const [choice, sheet] of [
    [/^Expense/, /expense/i],
    [/^Card/, /card/i],
  ] as const) {
    await page.getByRole("button", { name: "Add", exact: true }).tap();
    await page.getByRole("dialog", { name: "Add" }).getByRole("button", { name: choice }).tap();
    const opened = page.getByRole("dialog", { name: sheet });
    await expect(opened).toBeVisible();
    await page.waitForTimeout(700);
    await expect(opened).toBeVisible();
    await page.goBack();
    await expect(opened).toBeHidden();
    await onHome(page);
  }
  // And + still answers after.
  await page.getByRole("button", { name: "Add", exact: true }).tap();
  await expect(page.getByRole("dialog", { name: "Add" })).toBeVisible();
  await swipe(page, [200, 200], [200, 400]);
  await expect(page.getByRole("dialog", { name: "Add" })).toBeHidden();
});
