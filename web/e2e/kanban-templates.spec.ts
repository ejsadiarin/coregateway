import { boardOption, deleteBoard, expect, login, newBoard, test } from "./fixtures";

test.beforeEach(async ({ page }) => {
  await login(page);
});

// coreban#58: a board's template fills New card with its title start,
// description and labels; the card made from it is an ordinary card.
test("a template fills New card with its title, description and labels", async ({ page }) => {
  await newBoard(page, "Templates");
  const main = page.getByRole("main");

  await boardOption(page, "Labels");
  const labels = page.getByRole("dialog", { name: "Labels" });
  await labels.getByLabel("New label").fill("P&G");
  await labels.getByRole("button", { name: "Add", exact: true }).click();
  await expect(labels.getByText("P&G", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");

  await boardOption(page, "Templates");
  const templates = page.getByRole("dialog", { name: "Templates" });
  await expect(templates.getByText(/No templates yet/)).toBeVisible();
  await templates.getByRole("button", { name: "New template" }).click();
  await templates.getByLabel("Name").fill("P&G email");
  await templates.getByLabel("Title starts with").fill("[P&G] ");
  await templates.getByLabel("Description").fill("- [ ] draft\n- [ ] send");
  await templates.getByRole("button", { name: "P&G", exact: true }).click();
  await templates.getByRole("button", { name: "Add template" }).click();
  await expect(templates.getByRole("button", { name: "Edit template P&G email" })).toBeVisible();
  await page.keyboard.press("Escape");

  await main.getByRole("button", { name: "New card" }).click();
  const composer = page.getByRole("dialog", { name: "New card" });
  await composer.getByRole("textbox", { name: "Title" }).fill("medical forms");
  await composer.getByRole("button", { name: "Template" }).click();
  await composer.getByRole("button", { name: /^P&G email/ }).click();
  await expect(composer.getByRole("textbox", { name: "Title" })).toHaveValue("[P&G] medical forms");
  await expect(composer.getByRole("textbox", { name: "Description" })).toHaveValue("- [ ] draft\n- [ ] send");
  await composer.getByRole("button", { name: "Create" }).click();
  await expect(composer).toBeHidden();

  await expect(main.getByRole("button", { name: /^\[P&G\] medical forms, Todo, .*labels P&G$/ })).toBeVisible();
});

// coregateway#230: a template also picks the column a card starts in and
// its reminders, which take the place of the usual ones once it has a date.
test("a template starts a card in its column with its reminders", async ({ page, consoleErrors }) => {
  const name = await newBoard(page, "Event templates");
  const main = page.getByRole("main");

  await page.getByRole("button", { name: "Add column" }).click();
  const columnDialog = page.getByRole("dialog", { name: "Add column" });
  await columnDialog.getByRole("textbox", { name: "Name" }).fill("Events");
  await columnDialog.getByRole("button", { name: "Add" }).click();
  await expect(main.getByRole("region", { name: /^Events \(/ })).toBeVisible();

  await boardOption(page, "Templates");
  const templates = page.getByRole("dialog", { name: "Templates" });
  await templates.getByRole("button", { name: "New template" }).click();
  await templates.getByLabel("Name").fill("Event");
  await templates.getByLabel("Column").click();
  await page.getByRole("option", { name: /Events/ }).click();
  await templates.getByRole("button", { name: "Add reminder" }).click();
  await page.getByRole("menuitem", { name: "1 hour before" }).click();
  await templates.getByRole("button", { name: "Another" }).click();
  await page.getByRole("menuitem", { name: "The day before at 09:00" }).click();
  await expect(templates.getByText(/A card with a time takes the “before” ones/)).toBeVisible();
  await templates.getByRole("button", { name: "Add template" }).click();
  const row = templates.getByRole("button", { name: "Edit template Event" });
  await expect(row).toContainText("Events");
  await expect(row).toContainText("2 reminders");
  await page.keyboard.press("Escape");

  await main.getByRole("button", { name: "New card" }).click();
  const composer = page.getByRole("dialog", { name: "New card" });
  const chip = (text: string) => composer.getByRole("button", { name: new RegExp(`^Reminders: .*${text}`) });
  await composer.getByRole("textbox", { name: "Title" }).fill("Team dinner");
  await composer.getByRole("button", { name: "Template" }).click();
  await composer.getByRole("button", { name: /^Event/ }).click();
  await expect(composer.getByRole("button", { name: "Column: Events" })).toBeVisible();

  // A day takes the day's reminder in place of 08:00 on it; a time, the hour before.
  const day = new Date(Date.now() + 10 * 86_400_000).toLocaleDateString("en-CA");
  await composer.getByRole("button", { name: "Date", exact: true }).click();
  await composer.getByLabel("Due", { exact: true }).fill(day);
  await expect(chip("The day before at 09:00")).toBeVisible();
  await expect(chip("On the day at 08:00")).toHaveCount(0);
  await composer.getByRole("switch", { name: "Time" }).click();
  await composer.getByLabel("At (due time, in your timezone)").fill("19:00");
  await expect(chip("1 hour before")).toBeVisible();
  await expect(chip("At due")).toHaveCount(0);
  await expect(chip("The day before at 09:00")).toHaveCount(0);

  await composer.getByRole("button", { name: "Create" }).click();
  await expect(composer).toBeHidden();
  const events = main.getByRole("region", { name: /^Events \(/ });
  await events.getByRole("button", { name: /^Team dinner/ }).click();
  const editor = page.getByRole("dialog", { name: "Edit card" });
  await expect(editor.getByRole("region", { name: "Reminders" }).getByRole("listitem")).toHaveCount(1);
  await editor.getByRole("button", { name: "Close", exact: true }).click();
  await expect(editor).toBeHidden();

  await deleteBoard(page, name);
  expect(consoleErrors).toEqual([]);
});
