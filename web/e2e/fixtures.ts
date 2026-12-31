import { test as base, expect, type Locator, type Page } from "@playwright/test";

// Matches scripts/e2e-up.sh, which seeds this admin into a throwaway database.
export const ADMIN = {
  email: process.env.E2E_ADMIN_EMAIL ?? "admin@e2e.local",
  password: process.env.E2E_ADMIN_PASSWORD ?? "e2e-admin-pass-123",
};

// Fails a test on any console error except the browser's own line for a
// non-2xx response ("Failed to load resource: … 401/409"): those are expected
// when the app checks /me or a guard refuses. A CORS block or a React
// warning (duplicate keys, invalid hooks) is a real bug and fails here.
export const test = base.extend<{ consoleErrors: string[] }>({
  consoleErrors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on("console", (m) => {
        if (m.type() === "error" && !m.text().startsWith("Failed to load resource")) errors.push(m.text());
      });
      page.on("pageerror", (e) => errors.push(e.message));
      // Money nudges become messages and pushes: what one test spends must
      // not reach another's bell. money-plan.spec.ts lets them through.
      await page.route("**/api/coreban/messages/money", (route) => route.fulfill({ status: 204 }));
      // Clear air, whatever it is like outside today.
      await page.route("https://air-quality-api.open-meteo.com/**", (route) => route.fulfill({ json: { current: { aerosol_optical_depth: 0.05, pm2_5: 5 } } }));
      await use(errors);
      expect(errors, "console errors").toEqual([]);
    },
    { auto: true },
  ],
});
export { expect };

// The gateway the web calls, for requests a test makes "elsewhere" with the
// page's own session. scripts/e2e-up.sh serves it on :18080 beside the web.
export const API_URL =
  process.env.E2E_API_URL ?? (process.env.E2E_BASE_URL ?? "http://localhost:3001").replace(/:3001$/, ":18080");

export async function login(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(ADMIN.email);
  await page.getByLabel("Password").fill(ADMIN.password);
  await page.getByRole("button", { name: "Access System" }).click();
  await page.waitForURL("**/dashboard");
  await readMessages(page);
}

// readMessages reads every message an earlier test left, so none opens as
// the pop-up over this one (coregateway#212).
export async function readMessages(page: Page) {
  const res = await page.request.get(`${API_URL}/api/coreban/messages`);
  if (!res.ok()) return;
  const { messages } = (await res.json()) as { messages: { id: string; read_at: string | null }[] };
  const ids = messages.filter((m) => !m.read_at).map((m) => m.id);
  if (ids.length) await page.request.post(`${API_URL}/api/coreban/messages/read`, { data: { ids } });
}

// newBoard creates a uniquely named board and opens it, so tests never
// collide with each other or with a previous run on the same stack.
export async function newBoard(page: Page, prefix: string): Promise<string> {
  const name = `${prefix} ${Date.now().toString(36)}`;
  await page.goto("/dashboard/kanban");
  // A first paint that re-mounts (last-seen data restoring, then read
  // again) can clear a value typed too early: type until it holds.
  await expect(async () => {
    await page.getByLabel("New board").fill(name);
    await expect(page.getByLabel("New board")).toHaveValue(name, { timeout: 1000 });
  }).toPass();
  await page.getByRole("main").getByRole("button", { name: "Create" }).click();
  await page.getByRole("main").getByText(name, { exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  return name;
}

// newDrawBoard creates a uniquely named Draw board and opens its editor.
export async function newDrawBoard(page: Page, prefix: string): Promise<string> {
  const name = `${prefix} ${Date.now().toString(36)}`;
  await page.goto("/dashboard/draw");
  await page.getByLabel("New board title").fill(name);
  await page.getByRole("button", { name: "New board" }).click();
  await page.waitForURL(/\/dashboard\/draw\/[0-9a-f-]+/);
  await expect(page.getByRole("link", { name: "Boards" })).toBeVisible();
  return name;
}

// holdToConfirm holds a HoldToConfirm button down until it confirms: it
// turns done, or its dialog has already closed it away.
export async function holdToConfirm(page: Page, button: Locator) {
  await button.hover();
  await page.mouse.down();
  await expect
    .poll(() => button.evaluateAll((els) => els.length === 0 || els[0].hasAttribute("data-done")))
    .toBe(true);
  await page.mouse.up();
}

export async function deleteBoard(page: Page, name: string) {
  await page.goto("/dashboard/kanban");
  await page.getByRole("button", { name: `Delete ${name}` }).click();
  const hold = page.getByRole("alertdialog").getByRole("button", { name: "Hold to delete" });
  // A tap alone doesn't delete.
  await hold.click();
  await expect(page.getByRole("alertdialog")).toBeVisible();
  await holdToConfirm(page, hold);
  await expect(page.getByRole("main").getByText(name, { exact: true })).toHaveCount(0);
}

export const column = (page: Page, name: string, status: string) =>
  page.getByRole("region", { name: `${name} (${status})` });

// addCard creates a card from the board's New card dialog: in the board's
// first Todo column, or in columnName when given (through that column's +).
export async function addCard(page: Page, title: string, columnName?: string) {
  if (columnName) await page.getByRole("button", { name: `Add a card to ${columnName}` }).click();
  else await page.getByRole("main").getByRole("button", { name: "New card" }).click();
  const dialog = page.getByRole("dialog", { name: "New card" });
  await dialog.getByRole("textbox", { name: "Title" }).fill(title);
  await dialog.getByRole("button", { name: "Create" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("main").getByText(title, { exact: true })).toBeVisible();
}

export async function columnAction(page: Page, columnName: string, item: string) {
  await page.getByRole("button", { name: `${columnName} column actions` }).click();
  await page.getByRole("menuitem", { name: item }).click();
}

// drag moves a card with real pointer events: dnd-kit only starts a drag
// after the pointer travels past its activation distance, so a single jump
// (locator.dragTo) is not enough.
export async function drag(page: Page, card: Locator, to: { x: number; y: number }) {
  const from = await card.boundingBox();
  if (!from) throw new Error("card is not visible");
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + from.width / 2 + 10, from.y + from.height / 2 + 10, { steps: 5 });
  await page.mouse.move(to.x, to.y, { steps: 25 });
  await page.mouse.up();
}

// boardOption picks an item of a board's ⋯ menu: Weekly, Default board,
// Labels, Templates, Archived cards, Add column, Keyboard shortcuts.
export async function boardOption(page: Page, name: string) {
  await page.getByRole("main").getByRole("button", { name: "Board options" }).click();
  await page.getByRole("menu").locator('[role^="menuitem"]', { hasText: name }).first().click();
}

// boardMark is the header's quiet mark that a board is weekly or the
// default ("Weekly board", "Default board").
export const boardMark = (page: Page, name: "Weekly board" | "Default board") =>
  page.getByRole("main").getByRole("img", { name, exact: true });

// switchToWeekly turns on a board's Weekly cadence and declines the plan
// and review reminders it offers (coregateway#126).
export async function switchToWeekly(page: Page) {
  await boardOption(page, "Weekly");
  await page.getByRole("dialog", { name: "Add weekly reminders?" }).getByRole("button", { name: "Not now" }).click();
  await expect(page.getByRole("main").getByRole("navigation", { name: "Weeks" })).toBeVisible();
}

// outlookToday answers the outlook as it is, but for today's figures.
export async function outlookToday(page: Page, today: Record<string, number>) {
  await page.route("**/api/budget/outlook*", async (route) => {
    const res = await route.fetch();
    const o = (await res.json()) as { today: object };
    await route.fulfill({ response: res, json: { ...o, today: { ...o.today, ...today } } });
  });
}

// display picks an item of a board's Display menu: Status or Date (how the
// list is grouped), Show subtasks, and on a phone the view.
export async function display(page: Page, name: string) {
  await page.getByRole("main").getByRole("button", { name: "Display" }).click();
  await page.getByRole("menu").locator('[role^="menuitem"]', { hasText: name }).first().click();
  await expect(page.getByRole("menu")).toHaveCount(0);
}

// pick chooses in one of a card's pickers, in the card window or New card:
// its button, then an option.
export async function pick(dialog: Locator, property: string | RegExp, option: string | RegExp) {
  await dialog.getByRole("button", { name: property, exact: true }).click();
  await dialog.getByRole("option", { name: option }).click();
}

// cardOption opens a card's ⋯ menu and gives an item of it.
export async function cardOption(editor: Locator, name: string) {
  await editor.getByRole("button", { name: "Card options" }).click();
  return editor.getByRole("button", { name, exact: true });
}
