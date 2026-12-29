import type { Locator } from "@playwright/test";

import { addCard, API_URL, cardOption, column, deleteBoard, display, expect, login, newBoard, pick, test } from "./fixtures";

// Subtasks (coreban#72, #73): a card under another on its board, nested at
// any depth, linked from either end.

test.beforeEach(async ({ page }) => {
  await login(page);
});

// A subtask's own ⋯ menu, on its row.
async function subtaskOption(editor: Locator, subtask: string, name: string) {
  await editor.getByRole("button", { name: `Options for ${subtask}` }).click();
  await editor.getByRole("button", { name, exact: true }).click();
}

async function openParent(editor: Locator) {
  await editor.getByRole("button", { name: /^Parent: / }).click();
  await editor.getByRole("button", { name: "Open the parent" }).click();
}

test("a card is put under a parent, taken out, and put under another", async ({ page }) => {
  const name = await newBoard(page, "Subtasks");
  await addCard(page, "Alpha");
  await addCard(page, "Bravo");
  await addCard(page, "Charlie");
  const main = page.getByRole("main");
  const editor = page.getByRole("dialog", { name: "Edit card" });

  await main.getByText("Charlie", { exact: true }).click();
  await pick(editor, "Parent", "Alpha");
  await expect(editor.getByRole("button", { name: "Parent: Alpha" })).toBeVisible();

  await editor.getByRole("button", { name: "Parent: Alpha" }).click();
  await editor.getByRole("button", { name: "Remove from parent" }).click();
  await pick(editor, "Parent", "Bravo");
  await expect(editor.getByRole("button", { name: "Parent: Bravo" })).toBeVisible();

  // It holds after a reload: coreban has it.
  await page.reload();
  await expect(editor.getByRole("button", { name: "Parent: Bravo" })).toBeVisible();
  // The parent row opens the parent, which lists it.
  await openParent(editor);
  await expect(editor.getByRole("textbox", { name: "Title", exact: true })).toHaveValue("Bravo");
  await expect(editor.getByRole("button", { name: /Charlie/ }).first()).toBeVisible();
  await deleteBoard(page, name);
});

test("subtasks nest, fold, and take New card with the parent picked", async ({ page }) => {
  const name = await newBoard(page, "Nested");
  await addCard(page, "Internship documents");
  const main = page.getByRole("main");
  const editor = page.getByRole("dialog", { name: "Edit card" });

  await main.getByText("Internship documents", { exact: true }).click();
  await editor.getByLabel("New subtask", { exact: true }).fill("CTP");
  await editor.getByLabel("New subtask", { exact: true }).press("Enter");
  await expect(editor.getByRole("button", { name: "CTP", exact: true })).toBeVisible();

  // A subtask under the subtask, from its row.
  await subtaskOption(editor, "CTP", "Add a subtask under it");
  await editor.getByLabel("New subtask under CTP").fill("Sign it myself");
  await editor.getByLabel("New subtask under CTP").press("Enter");
  await expect(editor.getByRole("button", { name: "Sign it myself", exact: true })).toBeVisible();

  // Folding CTP hides its subtasks.
  await editor.getByRole("button", { name: "Fold the subtasks of CTP" }).click();
  await expect(editor.getByRole("button", { name: "Sign it myself", exact: true })).toBeHidden();
  await editor.getByRole("button", { name: "Unfold the subtasks of CTP" }).click();
  await expect(editor.getByRole("button", { name: "Sign it myself", exact: true })).toBeVisible();

  // New card opens with this card as its parent.
  await editor.getByRole("button", { name: "New card as a subtask" }).click();
  const composer = page.getByRole("dialog", { name: "New card" });
  await expect(composer.getByRole("button", { name: /Internship documents/ })).toBeVisible();
  await composer.getByRole("textbox", { name: "Title", exact: true }).fill("Endorsement letter");
  await composer.getByRole("textbox", { name: "Description" }).fill("Send with the CTP");
  await composer.getByRole("button", { name: "Create" }).click();
  await expect(composer).toHaveCount(0);
  await expect(editor.getByRole("button", { name: "Endorsement letter", exact: true })).toBeVisible();

  // The parent can't go under its own subtask's subtask.
  await page.reload();
  await editor.getByRole("button", { name: "Sign it myself", exact: true }).click();
  await expect(editor.getByRole("textbox", { name: "Title", exact: true })).toHaveValue("Sign it myself");
  await openParent(editor);
  await expect(editor.getByRole("textbox", { name: "Title", exact: true })).toHaveValue("CTP");
  await openParent(editor);
  await expect(editor.getByRole("textbox", { name: "Title", exact: true })).toHaveValue("Internship documents");
  await editor.getByRole("button", { name: "Parent", exact: true }).click();
  await expect(page.getByText("No other card on this board can be its parent.")).toBeVisible();
  await page.keyboard.press("Escape");
  await deleteBoard(page, name);
});

test("a card moves to another board with its subtasks, and opens there", async ({ page }) => {
  const other = `Moved to ${Date.now().toString(36)}`;
  const made = await page.request.post(`${API_URL}/api/coreban/boards`, { data: { name: other } });
  expect(made.ok()).toBe(true);
  const name = await newBoard(page, "Move from");
  await addCard(page, "Internship documents");
  const main = page.getByRole("main");
  const editor = page.getByRole("dialog", { name: "Edit card" });

  await main.getByText("Internship documents", { exact: true }).click();
  await editor.getByLabel("New subtask", { exact: true }).fill("CTP");
  await editor.getByLabel("New subtask", { exact: true }).press("Enter");
  await expect(editor.getByRole("button", { name: "CTP", exact: true })).toBeVisible();

  await (await cardOption(editor, "Move to board")).click();
  await editor.getByRole("option", { name: other }).click();
  // It opens on the board it went to: the editor names that board.
  await expect(editor.getByText(other, { exact: true })).toBeVisible();
  const to = (made.ok() && ((await made.json()) as { id: string }).id) || "";
  await expect(page).toHaveURL(new RegExp(`/dashboard/kanban/${to}\\?card=`));
  await expect(editor.getByRole("textbox", { name: "Title", exact: true })).toHaveValue("Internship documents");
  await expect(editor.getByRole("button", { name: "CTP", exact: true })).toBeVisible();
  await editor.getByRole("button", { name: "Close", exact: true }).click();
  await expect(editor).toBeHidden();
  // Closed, the card's new board stays open.
  await expect(page).toHaveURL(new RegExp(`/dashboard/kanban/${to}$`));
  await expect(main.getByText("Internship documents", { exact: true })).toBeVisible();
  // Subtasks show on the board once shown.
  await expect(main.getByText("CTP", { exact: true })).toHaveCount(0);
  await display(page, "Show subtasks");
  await expect(main.getByText("CTP", { exact: true })).toBeVisible();

  await deleteBoard(page, other);
  await deleteBoard(page, name);
});

test("a card made as a subtask posts no note in the Feed; one without a parent does", async ({ page }) => {
  const tag = Date.now().toString(36);
  const name = await newBoard(page, "Feed posts");
  const plain = `Plain card ${tag}`;
  const sub = `Subtask card ${tag}`;
  await addCard(page, plain);
  const editor = page.getByRole("dialog", { name: "Edit card" });
  await page.getByRole("main").getByText(plain, { exact: true }).click();
  await editor.getByRole("button", { name: "New card as a subtask" }).click();
  const composer = page.getByRole("dialog", { name: "New card" });
  await composer.getByRole("textbox", { name: "Title", exact: true }).fill(sub);
  await composer.getByRole("button", { name: "Create" }).click();
  await expect(composer).toHaveCount(0);
  await expect(editor.getByRole("button", { name: sub, exact: true })).toBeVisible();

  await page.goto("/dashboard/feed");
  await expect(page.getByText(plain, { exact: true })).toBeVisible();
  await expect(page.getByText(sub, { exact: true })).toHaveCount(0);
  await deleteBoard(page, name);
});

test("a subtask's status changes from its row", async ({ page }) => {
  const name = await newBoard(page, "Sub status");
  await addCard(page, "CTP");
  const editor = page.getByRole("dialog", { name: "Edit card" });
  await page.getByRole("main").getByText("CTP", { exact: true }).click();
  await editor.getByLabel("New subtask", { exact: true }).fill("Personal sign");
  await editor.getByLabel("New subtask", { exact: true }).press("Enter");

  await editor.getByRole("button", { name: "Status of Personal sign: Todo. Change it" }).click();
  await page.getByRole("option", { name: "Doing" }).click();
  await expect(editor.getByRole("button", { name: "Status of Personal sign: In progress. Change it" })).toBeVisible();
  await editor.getByRole("button", { name: "Status of Personal sign: In progress. Change it" }).click();
  await page.getByRole("option", { name: "Done" }).click();
  await expect(editor.getByRole("button", { name: "Status of Personal sign: Done. Change it" })).toBeVisible();
  await editor.getByRole("button", { name: "Close", exact: true }).click();
  await display(page, "Show subtasks");
  await expect(column(page, "Done", "Done").getByText("Personal sign", { exact: true })).toBeVisible();
  await deleteBoard(page, name);
});

test("a subtask opened from its card goes back to that card", async ({ page }) => {
  const name = await newBoard(page, "Back");
  await addCard(page, "Internship");
  const main = page.getByRole("main");
  const editor = page.getByRole("dialog", { name: "Edit card" });
  const title = editor.getByRole("textbox", { name: "Title", exact: true });
  await main.getByText("Internship", { exact: true }).click();
  await editor.getByLabel("New subtask", { exact: true }).fill("CTP");
  await editor.getByLabel("New subtask", { exact: true }).press("Enter");
  await subtaskOption(editor, "CTP", "Add a subtask under it");
  await editor.getByLabel("New subtask under CTP").fill("Sign it");
  await editor.getByLabel("New subtask under CTP").press("Enter");
  await expect(editor.getByRole("button", { name: "Sign it", exact: true })).toBeVisible();

  // A nested subtask, opened from the top card: Back goes to the top card.
  await expect(editor.getByRole("button", { name: /^Back to/ })).toHaveCount(0);
  await editor.getByRole("button", { name: "Sign it", exact: true }).click();
  await expect(title).toHaveValue("Sign it");
  await editor.getByRole("button", { name: "Back to Internship" }).click();
  await expect(title).toHaveValue("Internship");

  // Two steps down, then closing goes back one at a time, then to the board.
  await editor.getByRole("button", { name: "CTP", exact: true }).click();
  await expect(title).toHaveValue("CTP");
  await editor.getByRole("button", { name: "Sign it", exact: true }).click();
  await expect(title).toHaveValue("Sign it");
  await page.keyboard.press("Escape");
  await expect(title).toHaveValue("CTP");
  await page.goBack();
  await expect(title).toHaveValue("Internship");
  await editor.getByRole("button", { name: "Close", exact: true }).click();
  await expect(editor).toHaveCount(0);
  await expect(page).not.toHaveURL(/card=/);
  await deleteBoard(page, name);
});

test("subtasks stay inside their parent on the board until shown", async ({ page }) => {
  const name = await newBoard(page, "Hidden subtasks");
  await addCard(page, "Internship");
  const main = page.getByRole("main");
  const editor = page.getByRole("dialog", { name: "Edit card" });
  await main.getByText("Internship", { exact: true }).click();
  await editor.getByLabel("New subtask", { exact: true }).fill("Email Tim");
  await editor.getByLabel("New subtask", { exact: true }).press("Enter");
  await expect(editor.getByRole("button", { name: "Email Tim", exact: true })).toBeVisible();
  await editor.getByRole("button", { name: "Close", exact: true }).click();
  await expect(editor).toBeHidden();

  // Hidden on the board, in the List view too; the parent shows its progress.
  await expect(main.getByText("Email Tim", { exact: true })).toHaveCount(0);
  await expect(main.getByRole("button", { name: /^Internship,/ })).toBeVisible();
  await main.getByRole("group", { name: "View" }).getByRole("button", { name: "List" }).click();
  await expect(main.getByText("Email Tim", { exact: true })).toHaveCount(0);
  await main.getByRole("group", { name: "View" }).getByRole("button", { name: "Board" }).click();

  // The filter finds it through its parent.
  await main.getByRole("searchbox", { name: "Filter cards" }).fill("tim");
  await expect(main.getByRole("status", { name: "1 of 1 cards" })).toBeVisible();
  await expect(main.getByRole("button", { name: /^Internship,/ })).toBeVisible();
  await main.getByRole("searchbox", { name: "Filter cards" }).fill("");

  // Shown, and the choice stays after a reload.
  await display(page, "Show subtasks");
  await expect(main.getByText("Email Tim", { exact: true })).toBeVisible();
  await page.reload();
  await expect(main.getByText("Email Tim", { exact: true })).toBeVisible();
  await display(page, "Show subtasks");
  await expect(main.getByText("Email Tim", { exact: true })).toHaveCount(0);

  // Taken out of its parent, it shows on the board.
  await main.getByText("Internship", { exact: true }).click();
  await subtaskOption(editor, "Email Tim", "Take out of this card");
  await expect(editor.getByRole("button", { name: "Email Tim", exact: true })).toHaveCount(0);
  await editor.getByRole("button", { name: "Close", exact: true }).click();
  await expect(main.getByText("Email Tim", { exact: true })).toBeVisible();
  await deleteBoard(page, name);
});
