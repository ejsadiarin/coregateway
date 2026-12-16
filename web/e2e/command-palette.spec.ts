import type { Page } from "@playwright/test";
import { API_URL as api, expect, login, newBoard, test } from "./fixtures";

// The command palette (coregateway#169): Ctrl+K / ⌘K from anywhere, to go
// to a screen, a page or a board, or to run an action.

const palette = (page: Page) => page.getByRole("dialog", { name: "Go to" });

async function openPalette(page: Page) {
  // The header's button comes with the palette: the app is up to hear the key.
  await expect(page.getByRole("button", { name: "Go to" })).toBeVisible();
  await page.keyboard.press("Control+k");
  await expect(palette(page)).toBeVisible();
}

async function go(page: Page, typed: string, option: string | RegExp) {
  await openPalette(page);
  await page.keyboard.type(typed);
  await expect(palette(page).getByRole("option", { name: option, exact: true }).first()).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("Enter");
  await expect(palette(page)).toHaveCount(0);
}

test("Ctrl+K goes to a screen, and remembers it first next time", async ({ page }) => {
  await login(page);
  await go(page, "budg", "Budget");
  await expect(page).toHaveURL(/\/dashboard\/budget$/);

  await openPalette(page);
  await expect(palette(page).getByRole("option").first()).toHaveText("Budget");
  // Esc closes it, as Ctrl+K again would.
  await page.keyboard.press("Escape");
  await expect(palette(page)).toHaveCount(0);

  await go(page, "settings vault", "Settings: Vault");
  await expect(page).toHaveURL(/\/dashboard\/settings#vault$/);
});

test("a page opens by its title, and a board by its name", async ({ page }) => {
  await login(page);
  const title = `Palette page ${Date.now().toString(36)}`;
  const posted = await page.request.post(`${api}/api/coreban/notes`, { data: { text: `${title}\nBody` } });
  const id = ((await posted.json()) as { id: string }).id;
  expect((await page.request.patch(`${api}/api/coreban/notes/${id}`, { data: { page: true } })).ok()).toBe(true);
  const board = await newBoard(page, "Palette board");
  const boardUrl = page.url();

  await page.goto("/dashboard");
  await go(page, title, title);
  await expect(page).toHaveURL(new RegExp(`/dashboard/feed/pages/${id}$`));

  await go(page, board, new RegExp(`^${board}`));
  await expect(page).toHaveURL(boardUrl);
});

test("the default Kanban board has its own row under Go to", async ({ page }) => {
  await login(page);
  const board = await newBoard(page, "Palette default");
  const boardUrl = page.url();
  const id = boardUrl.split("/").pop();
  const made = await page.request.patch(`${api}/api/coreban/boards/${id}`, { data: { default: true } });
  expect(made.ok(), await made.text()).toBe(true);

  await page.goto("/dashboard");
  await go(page, "default board", new RegExp(`^Kanban → Default board\\s*${board}`));
  await expect(page).toHaveURL(boardUrl);

  // Kanban itself still comes first for its own name.
  await go(page, "kanban", "Kanban");
  await expect(page).toHaveURL(/\/dashboard\/kanban$/);
});

test("actions run, and anything typed can be searched in the Feed", async ({ page }) => {
  await login(page);
  const before = await page.evaluate(() => document.documentElement.dataset.theme);
  await go(page, "switch theme", "Switch theme");
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.theme)).not.toBe(before);

  await go(page, "new kanban", "New Kanban board");
  await expect(page.getByLabel("New board")).toBeFocused();

  await openPalette(page);
  await page.keyboard.type("dentist appointment");
  await palette(page).getByRole("option", { name: "Search the Feed for “dentist appointment”" }).click();
  await expect(page).toHaveURL(/\/dashboard\/feed$/);
  await expect(page.getByRole("searchbox", { name: "Search the Feed" })).toHaveValue("dentist appointment");
});

test("Ctrl+K opens it from inside a page's editor, Vim keys on", async ({ page }) => {
  await login(page);
  await page.evaluate(() => localStorage.setItem("pages:vim", "1"));
  const posted = await page.request.post(`${api}/api/coreban/notes`, { data: { text: "Editor palette\nline" } });
  const id = ((await posted.json()) as { id: string }).id;
  await page.request.patch(`${api}/api/coreban/notes/${id}`, { data: { page: true } });
  await page.goto(`/dashboard/feed/pages/${id}`);
  await page.getByRole("textbox", { name: "Page text" }).getByText("line", { exact: true }).click();
  await openPalette(page);
  await page.keyboard.press("Escape");
  // The key went to the palette, not into the page.
  await expect.poll(async () => ((await (await page.request.get(`${api}/api/coreban/notes/${id}`)).json()) as { text: string }).text).toBe(
    "Editor palette\nline",
  );
  await page.evaluate(() => localStorage.removeItem("pages:vim"));
});

test("on a phone, the header's button opens it", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page);
  await page.getByRole("button", { name: "Go to" }).click();
  await expect(palette(page)).toBeVisible();
  await page.keyboard.type("expenses");
  await palette(page).getByRole("option", { name: "Expenses", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard\/budget\/expenses$/);
});
