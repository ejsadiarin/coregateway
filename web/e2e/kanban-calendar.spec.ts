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
