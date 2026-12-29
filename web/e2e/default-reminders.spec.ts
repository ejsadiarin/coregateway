import { addCard, deleteBoard, expect, login, newBoard, test } from "./fixtures";

// A card that gets a date takes reminders by default (coregateway#217): at
// the due when it has a time, else 08:00 on its day, and 08:00 on the first
// day of a range.

test.beforeEach(async ({ page }) => {
  await login(page);
});

// Days from today, as the date inputs take them.
const daysOn = (n: number) => {
  const d = new Date(Date.now() + n * 86_400_000);
  return d.toLocaleDateString("en-CA");
};

test("New card picks reminders for its date, and they follow it until changed by hand", async ({ page, consoleErrors }) => {
  const name = await newBoard(page, "Default reminders");
  const main = page.getByRole("main");
  await main.getByRole("button", { name: "New card" }).click();
  const composer = page.getByRole("dialog", { name: "New card" });
  await composer.getByRole("textbox", { name: "Title" }).fill("Renew the passport");
  const chip = (text: string) => composer.getByRole("button", { name: new RegExp(`^Reminders: .*${text}`) });

  // A day: 08:00 on it.
  await composer.getByRole("button", { name: "Date", exact: true }).click();
  await composer.getByLabel("Due", { exact: true }).fill(daysOn(10));
  await expect(chip("On the day at 08:00")).toBeVisible();

  // A time: at the due instead.
  await composer.getByRole("switch", { name: "Time" }).click();
  await composer.getByLabel("At (due time, in your timezone)").fill("15:00");
  await expect(chip("At due")).toBeVisible();
  await expect(chip("On the day at 08:00")).toHaveCount(0);

  // A range: its first day too.
  await composer.getByRole("switch", { name: "Date range" }).click();
  await expect(chip("When it starts, at 08:00")).toBeVisible();
  await expect(chip("At due")).toBeVisible();

  // Removed by hand, a default stays removed.
  await chip("At due").click();
  await composer.getByRole("button", { name: "Remove “At due”" }).click();
  await page.keyboard.press("Escape");
  await composer.getByRole("button", { name: /^Date: / }).click();
  await composer.getByRole("switch", { name: "Time" }).click();
  await expect(chip("When it starts, at 08:00")).toBeVisible();
  await expect(chip("On the day at 08:00")).toHaveCount(0);

  await composer.getByRole("button", { name: "Create" }).click();
  await expect(composer).toHaveCount(0);

  // The card has the one left.
  await main.getByRole("button", { name: /^Renew the passport/ }).click();
  const editor = page.getByRole("dialog", { name: "Edit card" });
  await expect(editor.getByRole("region", { name: "Reminders" }).getByRole("listitem")).toHaveCount(1);
  await editor.getByRole("button", { name: "Close", exact: true }).click();
  await expect(editor).toBeHidden();

  await deleteBoard(page, name);
  expect(consoleErrors).toEqual([]);
});

test("a card given its first date in the editor takes the default reminder", async ({ page, consoleErrors }) => {
  const name = await newBoard(page, "Editor reminders");
  const main = page.getByRole("main");
  await addCard(page, "Book the dentist");

  await main.getByRole("button", { name: /^Book the dentist/ }).click();
  const editor = page.getByRole("dialog", { name: "Edit card" });
  await editor.getByRole("button", { name: "Date", exact: true }).click();
  await editor.getByLabel("Due", { exact: true }).fill(daysOn(5));
  await editor.getByRole("button", { name: "Close", exact: true }).click();
  await expect(editor).toBeHidden();

  await main.getByRole("button", { name: /^Book the dentist/ }).click();
  const reminders = editor.getByRole("region", { name: "Reminders" });
  await expect(reminders.getByRole("listitem")).toHaveCount(1);
  await expect(reminders.getByRole("listitem")).toContainText(/8:00 AM/);

  // A due moved later adds none: only the first date does.
  await editor.getByRole("button", { name: /^Date: / }).click();
  await editor.getByLabel("Due", { exact: true }).fill(daysOn(6));
  await editor.getByRole("button", { name: "Close", exact: true }).click();
  await expect(editor).toBeHidden();
  await main.getByRole("button", { name: /^Book the dentist/ }).click();
  await expect(reminders.getByRole("listitem")).toHaveCount(1);
  await editor.getByRole("button", { name: "Close", exact: true }).click();

  await deleteBoard(page, name);
  expect(consoleErrors).toEqual([]);
});
