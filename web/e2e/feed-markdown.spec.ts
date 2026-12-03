import type { Page } from "@playwright/test";

import { expect, login, test } from "./fixtures";

// Notes are written and read as markdown (#136): the editor shows it
// formatted as it is typed, its marks only on the line being edited, and
// the Feed renders it.

const unique = (prefix: string) => `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

const feed = (page: Page) => page.getByRole("log", { name: "Feed" });
const noteItem = (page: Page, text: string) =>
  feed(page)
    .getByRole("listitem")
    .filter({ hasText: text })
    .filter({ has: page.getByRole("button", { name: "Note actions" }) });

test.beforeEach(async ({ page }) => {
  await login(page);
  await page.goto("/dashboard/feed");
  await expect(page.getByRole("heading", { level: 1, name: "Feed" })).toBeVisible();
});

test("a note's markdown reads formatted in the Feed", async ({ page }) => {
  const word = unique("bold");
  const box = page.getByRole("textbox", { name: "New note" });
  await box.fill(`**${word}** and \`code\` and ~~gone~~\n- [ ] buy milk\n- [x] pay rent\n<b>raw</b>`);
  await page.getByRole("button", { name: "Send" }).click();

  const note = noteItem(page, word);
  await expect(note.locator("strong", { hasText: word })).toBeVisible();
  await expect(note.locator("code", { hasText: "code" })).toBeVisible();
  await expect(note.locator("del", { hasText: "gone" })).toBeVisible();
  await expect(note.getByRole("checkbox")).toHaveCount(2);
  await expect(note.getByRole("checkbox").nth(1)).toBeChecked();
  // Raw HTML is text, never markup.
  await expect(note.locator("b", { hasText: "raw" })).toHaveCount(0);
  await expect(note).toContainText("<b>raw</b>");
});

test("the editor hides a line's marks once the cursor leaves it", async ({ page }) => {
  const word = unique("Heading");
  const box = page.getByRole("textbox", { name: "New note" });
  await box.click();
  await box.pressSequentially(`# ${word}`);
  // On its line, the mark is there to edit.
  await expect(box).toContainText(`# ${word}`);
  await box.press("Shift+Enter");
  await box.pressSequentially("**strong**");
  // Off its line, the heading shows without its #.
  await expect(box).not.toContainText(`# ${word}`);
  await expect(box).toContainText(word);
  await expect(box).toContainText("**strong**");

  await box.press("Enter");
  await expect(box).toHaveText("", { useInnerText: true });
  const note = noteItem(page, word);
  await expect(note.getByRole("heading", { name: word })).toBeVisible();
  await expect(note.locator("strong", { hasText: "strong" })).toBeVisible();
});
