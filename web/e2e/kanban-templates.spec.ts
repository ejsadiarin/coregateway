import { expect, login, newBoard, test } from "./fixtures";

test.beforeEach(async ({ page }) => {
  await login(page);
});

// coreban#58: a board's template fills New card with its title start,
// description and labels; the card made from it is an ordinary card.
test("a template fills New card with its title, description and labels", async ({ page }) => {
  await newBoard(page, "Templates");
  const main = page.getByRole("main");

  await main.getByRole("button", { name: "Labels", exact: true }).click();
  const labels = page.getByRole("dialog", { name: "Labels" });
  await labels.getByLabel("New label").fill("P&G");
  await labels.getByRole("button", { name: "Add", exact: true }).click();
  await expect(labels.getByText("P&G", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");

  await main.getByRole("button", { name: "Templates", exact: true }).click();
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
  await page.getByRole("menuitem", { name: /P&G email/ }).click();
  await expect(composer.getByRole("textbox", { name: "Title" })).toHaveValue("[P&G] medical forms");
  await expect(composer.getByRole("textbox", { name: "Description" })).toHaveValue("- [ ] draft\n- [ ] send");
  await composer.getByRole("button", { name: "Create" }).click();
  await expect(composer).toBeHidden();

  await expect(main.getByRole("button", { name: /^\[P&G\] medical forms, Todo, .*labels P&G$/ })).toBeVisible();
});
