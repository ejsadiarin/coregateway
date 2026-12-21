import { boardOption, deleteBoard, expect, login, newBoard, test } from "./fixtures";

test.beforeEach(async ({ page }) => {
  await login(page);
});

// coregateway#231: a label's pencil opens one editor for its name and colour.
test("a label's name and colour are edited together from Labels", async ({ page, consoleErrors }) => {
  const name = await newBoard(page, "Label edit");
  await boardOption(page, "Labels");
  const labels = page.getByRole("dialog", { name: "Labels" });
  await labels.getByLabel("New label").fill("evnt");
  await labels.getByRole("button", { name: "Add", exact: true }).click();
  await expect(labels.getByText("evnt", { exact: true })).toBeVisible();

  await labels.getByRole("button", { name: "Edit label evnt" }).click();
  const editor = labels.getByRole("group", { name: "Edit label evnt" });
  await expect(editor.getByRole("radio", { name: "Automatic" })).toHaveAttribute("aria-checked", "true");
  await editor.getByLabel("Name").fill("Event");
  await editor.getByRole("radio", { name: "Purple" }).click();
  await editor.getByRole("button", { name: "Save" }).click();
  await expect(editor).toBeHidden();
  await expect(labels.getByText("Event", { exact: true })).toBeVisible();

  // Saved: it opens again as Purple, and Cancel leaves it as it is.
  await labels.getByRole("button", { name: "Edit label Event" }).click();
  const again = labels.getByRole("group", { name: "Edit label Event" });
  await expect(again.getByRole("radio", { name: "Purple" })).toHaveAttribute("aria-checked", "true");
  await again.getByLabel("Name").fill("Nope");
  await again.getByRole("button", { name: "Cancel" }).click();
  await expect(labels.getByText("Event", { exact: true })).toBeVisible();
  await expect(labels.getByRole("button", { name: "Delete label Event" })).toBeVisible();
  await page.keyboard.press("Escape");

  await deleteBoard(page, name);
  expect(consoleErrors).toEqual([]);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 412, height: 915 }, hasTouch: true, isMobile: true });

  // coregateway#232: New card scrolls only as far as its content, never
  // into the blank vaul hangs below a sheet.
  test("New card can't be scrolled past its content", async ({ page }) => {
    await newBoard(page, "Sheet scroll");
    await page.getByRole("button", { name: "New card" }).first().click();
    const composer = page.getByRole("dialog", { name: "New card" });
    await expect(composer.getByRole("textbox", { name: "Title" })).toBeVisible();
    const box = (await composer.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.wheel(0, 3000);
    await page.waitForTimeout(300);
    await expect(composer.getByRole("button", { name: "Create" })).toBeInViewport();
    expect(await composer.evaluate((el) => el.scrollTop)).toBe(0);
  });
});
