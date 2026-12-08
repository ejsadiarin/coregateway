import { addCard, deleteBoard, expect, login, newBoard, test } from "./fixtures";

// Calendar: every board's cards on the day they're due (coregateway#149).

test.beforeEach(async ({ page }) => {
  await login(page);
});

test("the Calendar shows a card on its due day and opens it on its board", async ({ page, consoleErrors }) => {
  const name = await newBoard(page, "Cal");
  const main = page.getByRole("main");
  await addCard(page, "File the taxes");
  await addCard(page, "No date yet");

  // Give the first card a due today.
  await main.getByRole("button", { name: /^File the taxes/ }).click();
  const editor = page.getByRole("dialog", { name: "Edit card" });
  await editor.getByRole("combobox", { name: "Due" }).click();
  await page.getByRole("option", { name: "Date", exact: true }).click();
  const today = await page.evaluate(() => new Date().toLocaleDateString("en-CA"));
  await editor.getByLabel("Day").fill(today);
  await editor.getByRole("button", { name: "Save" }).click();
  await expect(editor).toBeHidden();

  await page.goto("/dashboard/kanban");
  await main.getByRole("link", { name: "Calendar" }).click();
  await expect(page).toHaveURL(/\/dashboard\/kanban\/calendar$/);
  await expect(main.getByRole("heading", { level: 1, name: "Calendar" })).toBeVisible();

  // Today is chosen, and its list has the dated card but not the undated one.
  const days = main.getByRole("group", { name: /^Days of / });
  await expect(days.getByRole("button", { pressed: true })).toHaveAccessibleName(/\d+ due/);
  const list = main.getByRole("list", { name: /^Due / });
  await expect(list).toContainText("File the taxes");
  await expect(list).toContainText(name);
  await expect(main.getByText("No date yet")).toHaveCount(0);

  // Next month has nothing due from this board on its 1st.
  await main.getByRole("button", { name: "Next month" }).click();
  await expect(main.getByRole("list", { name: /^Due / }).getByText("File the taxes")).toHaveCount(0);
  await main.getByRole("button", { name: "Today" }).click();

  await list.getByRole("link", { name: /File the taxes/ }).click();
  await expect(page).toHaveURL(/\/dashboard\/kanban\/[^/?]+\?card=/);
  await expect(page.getByRole("dialog", { name: "Edit card" })).toBeVisible();

  await deleteBoard(page, name);
  expect(consoleErrors).toEqual([]);
});

// A board's Calendar view: its cards by due, opening in the board's editor.
test("a board shows its cards in a Calendar view", async ({ page, consoleErrors }) => {
  const name = await newBoard(page, "Cal view");
  const main = page.getByRole("main");
  await addCard(page, "Water the plants");
  await main.getByRole("button", { name: /^Water the plants/ }).click();
  const editor = page.getByRole("dialog", { name: "Edit card" });
  await editor.getByRole("combobox", { name: "Due" }).click();
  await page.getByRole("option", { name: "Date", exact: true }).click();
  const today = await page.evaluate(() => new Date().toLocaleDateString("en-CA"));
  await editor.getByLabel("Day").fill(today);
  await editor.getByRole("button", { name: "Save" }).click();
  await expect(editor).toBeHidden();

  await main.getByRole("group", { name: "View" }).getByRole("button", { name: "Calendar" }).click();
  const list = main.getByRole("list", { name: /^Due / });
  await expect(list).toContainText("Water the plants");
  // The view is kept: a reload opens the board in it again.
  await page.reload();
  await expect(main.getByRole("button", { name: "Calendar" })).toHaveAttribute("aria-pressed", "true");
  await list.getByRole("button", { name: /Water the plants/ }).click();
  await expect(page.getByRole("dialog", { name: "Edit card" })).toBeVisible();
  await page.keyboard.press("Escape");

  await main.getByRole("group", { name: "View" }).getByRole("button", { name: "Board" }).click();
  await deleteBoard(page, name);
  expect(consoleErrors).toEqual([]);
});

// Settings' Open the default board: Kanban goes straight to it, and the
// Kanban breadcrumb still lists every board.
test("Kanban can open the default board straight away", async ({ page, consoleErrors }) => {
  const name = await newBoard(page, "Quests");
  const main = page.getByRole("main");
  const star = main.getByRole("button", { name: "Default board" });
  if ((await star.getAttribute("aria-pressed")) !== "true") await star.click();
  await expect(star).toHaveAttribute("aria-pressed", "true");

  await page.goto("/dashboard/settings#kanban");
  const toggle = page.getByRole("switch", { name: "Open the default board" });
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  await expect(page.locator("#open-default-hint")).toContainText(name);
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "true");

  await page.getByRole("complementary").getByRole("button", { name: "Kanban", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  await expect(page).toHaveURL(/\/dashboard\/kanban\/[^/?]+$/);

  await page.getByRole("navigation", { name: "Breadcrumb" }).getByRole("button", { name: "Kanban" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Boards" })).toBeVisible();

  await page.goto("/dashboard/settings#kanban");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  await deleteBoard(page, name);
  expect(consoleErrors).toEqual([]);
});
